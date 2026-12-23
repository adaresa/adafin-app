import {
  SYNCPLAY_DRIFT_THRESHOLD_TICKS,
  SYNCPLAY_JOIN_TIMEOUT_MS,
  SYNCPLAY_RESUME_WINDOW_MS,
} from "@/constants/SyncPlay";
import type { SyncPlayRebuild } from "./controllerState";
import { SyncPlayPlaybackSync } from "./playbackSync";
import {
  estimatePosition,
  GROUP_ERRORS,
  isUnscopedGroupId,
  isValidQueue,
  queuePatch,
  RESTART_REASONS,
  ticks,
  time,
} from "./protocol";
import type {
  SyncPlayGroup,
  SyncPlayLauncher,
  SyncPlayPlayerAdapter,
  SyncPlayQueue,
} from "./types";

export abstract class SyncPlayGroupSync extends SyncPlayPlaybackSync {
  setConnected = (connected: boolean) => {
    if (this.connected === connected || this.disposed) return;
    this.connected = connected;
    this.update({ connected });
    // The leave sent as the socket dropped likely failed; resumeGroup() resends it first.
    if (connected && this.leaveOwed && !this.resumable) this.leaveQuietly();
    if (!connected) {
      const wasJoined = !!this.snapshot.group || !!this.expectedGroupId;
      this.rememberForResume();
      // The adapter also serves solo playback, and the socket closes on every backgrounding.
      const wasAway = this.away;
      this.resetGroup(wasJoined && !wasAway);
      if (wasJoined) {
        if (!wasAway) this.fail("disconnected");
        // The server does not always drop the member with the session at once.
        this.leaveQuietly();
      }
    }
  };

  refreshGroups = async () => {
    const generation = this.generation;
    await this.operation(async () => {
      await this.settleLeave();
      const groups = await this.transport.listGroups();
      if (generation === this.generation) this.update({ groups });
    });
  };

  getGroup = (groupId: string): Promise<SyncPlayGroup | undefined> => {
    if (!groupId) return Promise.reject(new Error("Invalid SyncPlay group id"));
    const generation = this.generation;
    const current = this.snapshot.group;
    return this.operation(async () => {
      const group = await this.transport.getGroup(groupId);
      // Never replace a newer websocket update, or join a group only asked about.
      if (
        generation === this.generation &&
        group?.GroupId === groupId &&
        current?.GroupId === groupId &&
        current === this.snapshot.group
      )
        this.update({
          group,
          groupState: group.State ?? this.snapshot.groupState,
        });
      return group;
    });
  };

  private beginJoin(groupId: string) {
    if (this.snapshot.group || this.expectedGroupId) {
      throw new Error("Already in a SyncPlay group");
    }
    this.expectedGroupId = groupId;
    this.joinTimer = setTimeout(() => {
      if (!this.expectedGroupId) return;
      this.resetGroup(true);
      this.fail("timeout");
      this.leaveQuietly();
    }, SYNCPLAY_JOIN_TIMEOUT_MS);
  }

  createGroup = async (
    name: string,
    rebuild: SyncPlayRebuild | null = null,
  ) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 64) {
      this.fail("invalid_name");
      throw new Error("Invalid SyncPlay group name");
    }
    await this.operation(async () => {
      await this.settleLeave();
      this.assertConnected();
      this.beginJoin("*");
      this.rebuilding = rebuild;
      const generation = this.generation;
      try {
        const group = await this.transport.createGroup(trimmed);
        // Older servers reply 204 and send only GroupJoined over the websocket.
        if (generation === this.generation && group && this.expectedGroupId) {
          this.handleGroupUpdate({
            Type: "GroupJoined",
            Data: group,
            GroupId: group.GroupId,
          });
        }
      } catch (error) {
        if (generation === this.generation) this.cancelJoin();
        throw error;
      }
    });
  };

  joinGroup = async (groupId: string, away = false) => {
    await this.operation(async () => {
      await this.settleLeave();
      this.assertConnected();
      this.beginJoin(groupId);
      this.resumingAway = away;
      const generation = this.generation;
      try {
        await this.transport.joinGroup(groupId);
      } catch (error) {
        if (generation === this.generation) this.cancelJoin();
        throw error;
      }
    });
  };

  leaveGroup = async () => {
    this.assertConnected();
    this.resumable = null;
    this.resetGroup(false);
    await this.operation(() => this.sendLeave());
  };

  private rememberForResume() {
    const group = this.snapshot.group;
    if (!group) {
      this.resumable ??= this.resuming;
      return;
    }
    this.resumable = {
      groupId: group.GroupId,
      leftAt: Date.now(),
      away: this.away,
      rebuild:
        group.Participants.length > 1
          ? null
          : (this.refilling ?? this.describeForRebuild(group)),
    };
  }

  private describeForRebuild(group: SyncPlayGroup): SyncPlayRebuild {
    const { clockOffsetMs, repeatMode } = this.snapshot;
    const playing = !!this.currentItem() && !this.stopped && !this.away;
    return {
      name: group.GroupName,
      itemIds: this.queue?.Playlist.map((item) => item.ItemId) ?? [],
      repeatMode,
      playback:
        playing && this.queue
          ? {
              index: this.queue.PlayingItemIndex,
              positionTicks: this.command
                ? estimatePosition(this.command, clockOffsetMs)
                : ticks(this.queue.StartPositionTicks),
              paused: this.pausedByGroup,
              // Connected still, it is the app going away, which closes the player itself.
              playerOpen: !this.connected && !!this.player?.getState().itemId,
            }
          : null,
    };
  }

  /** What to make again now, or null when the user has moved on to another video. */
  private rebuildForReturn(rebuild: SyncPlayRebuild): SyncPlayRebuild | null {
    const { itemIds, playback } = rebuild;
    const state = this.player?.getState();
    if (!state?.itemId)
      return playback?.playerOpen ? { ...rebuild, playback: null } : rebuild;
    if (!playback || state.itemId !== itemIds[playback.index]) return null;
    const { isPlaying, positionTicks } = state;
    // Paused by the drop itself, it stands where it was. Anything else is the user watching on alone.
    const untouched =
      !isPlaying &&
      Math.abs(positionTicks - playback.positionTicks) <=
        SYNCPLAY_DRIFT_THRESHOLD_TICKS;
    return untouched
      ? rebuild
      : {
          ...rebuild,
          playback: { ...playback, positionTicks, paused: !isPlaying },
        };
  }

  /** The new group gets the old one's queue, and carries on where it was if something was on. */
  private async refill({ itemIds, repeatMode, playback }: SyncPlayRebuild) {
    const send = (request: () => Promise<void>) =>
      this.playbackRequest(request).catch(() => {});
    if (playback) {
      const { index, positionTicks, paused } = playback;
      await send(() => this.transport.playItems(itemIds, index, positionTicks));
      // A new queue plays once everyone is ready, unless told otherwise before that.
      if (paused) await send(() => this.transport.pause());
    } else await send(() => this.transport.queueItems(itemIds, "Queue"));
    if (repeatMode !== "RepeatNone")
      await send(() => this.transport.setRepeatMode(repeatMode));
  }

  /** Not the user's Leave: a backgrounded app would hold everyone at the next seek. */
  suspendGroup = async () => {
    if (!this.snapshot.group && !this.expectedGroupId) return;
    this.rememberForResume();
    this.resetGroup(false);
    if (!this.connected) {
      this.leaveOwed = true;
      return;
    }
    await this.sendLeave();
  };

  resumeGroup = async () => {
    const resumable = this.resumable;
    if (
      !resumable ||
      this.disposed ||
      !this.connected ||
      this.snapshot.group ||
      this.expectedGroupId
    )
      return;
    // One attempt per return: a group that is gone must not be retried on every foregrounding.
    this.resumable = null;
    if (Date.now() - resumable.leftAt > SYNCPLAY_RESUME_WINDOW_MS) return;
    const { groupId, away, rebuild } = resumable;
    const { generation } = this;
    this.resuming = resumable;
    try {
      if (!rebuild || (await this.groupStillExists(groupId))) {
        if (generation === this.generation) await this.joinGroup(groupId, away);
        return;
      }
      // Dropped again, or in a group of the user's own choice by now.
      if (generation !== this.generation || this.expectedGroupId) return;
      const now = this.rebuildForReturn(rebuild);
      if (now) await this.createGroup(now.name, now);
    } catch {
    } finally {
      // Joining, it is owed until GroupJoined.
      if (this.resuming === resumable && !this.expectedGroupId)
        this.resuming = null;
    }
  };

  /** Asked after the leave is settled: until then the server may still list the group. */
  private groupStillExists(groupId: string) {
    return this.operation(async () => {
      await this.settleLeave();
      const groups = await this.transport.listGroups();
      return groups.some((group) => group.GroupId === groupId);
    });
  }

  /** The player closed: still a member until Leave, but the server stops waiting for this session. */
  stopWatching = async () => {
    if (!this.snapshot.group || this.away) return;
    this.away = true;
    this.cancelScheduledCommand();
    if (this.scheduled) clearTimeout(this.scheduled);
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.scheduled = this.readyTimer = null;
    this.readyPending = this.readyReportPending = false;
    this.loadingPlaylistId = this.launchedPlaylistId = null;
    this.readyPlaylistId = null;
    this.update({ watching: false });
    if (this.connected) await this.ignoreWaitOnServer(true);
  };

  /** A member's join makes the server resend the whole group state, loaded like a late join. */
  startWatching = async () => {
    const group = this.snapshot.group;
    if (!group || !this.away) return;
    this.assertConnected();
    this.restoring = group.GroupId;
    try {
      // The server keeps not waiting until it answers: a failed join leaves no player here.
      await this.operation(() => this.transport.joinGroup(group.GroupId));
    } catch (error) {
      this.restoring = null;
      throw error;
    }
  };

  private returnToPlayback() {
    if (!this.away) return;
    this.away = false;
    this.update({ watching: true });
    void this.ignoreWaitOnServer(this.snapshot.ignoreWait);
  }

  /** A refused request opens no player here, and a server waiting for this session would hold everyone. */
  protected async returning(request: () => Promise<void>) {
    const wasAway = this.away;
    this.returnToPlayback();
    try {
      await request();
    } catch (error) {
      if (wasAway && !this.loadingPlaylistId && !this.launchedPlaylistId)
        await this.stopWatching();
      throw error;
    }
  }

  /** The server's flag only. What the user chose stays in the snapshot. */
  private ignoreWaitOnServer(ignoreWait: boolean) {
    return this.playbackRequest(() =>
      this.transport.setIgnoreWait(ignoreWait),
    ).catch(() => {});
  }

  registerLauncher = (launcher: SyncPlayLauncher) => {
    this.launcher = launcher;
    void this.loadCurrentItem();
    return () => {
      if (this.launcher === launcher) this.launcher = null;
    };
  };

  registerPlayer = (player: SyncPlayPlayerAdapter) => {
    this.cancelScheduledCommand();
    this.player = player;
    const item = this.currentItem();
    if (this.snapshot.group && item) {
      // A quality or track change replaces the decoder; it must report Ready again so Jellyfin resends the command.
      if (this.readyPlaylistId === item.PlaylistItemId)
        this.expectedSeek = null;
      this.readyPlaylistId = null;
      this.readyPending = true;
      this.readyReportPending = false;
      this.startReadyTimeout();
      this.notifyBuffering(true);
    }
    this.flushCommand();
    return () => {
      if (this.player !== player) return;
      this.cancelScheduledCommand();
      this.player = null;
    };
  };

  handleGroupUpdate = (value: unknown) => {
    if (this.disposed || !this.connected || !value || typeof value !== "object")
      return;
    const update = value as { Type?: string; GroupId?: string; Data?: unknown };
    const data = update.Data;
    const unscoped = isUnscopedGroupId(update.GroupId);
    if (update.Type === "GroupJoined") {
      if (!data || typeof data !== "object") return;
      const group = data as SyncPlayGroup;
      if (
        !group.GroupId ||
        (update.GroupId && update.GroupId !== group.GroupId)
      )
        return;
      const restoring = this.restoring === group.GroupId;
      if (this.snapshot.group?.GroupId === group.GroupId && !restoring) return;
      if (
        !restoring &&
        (!this.expectedGroupId ||
          (this.expectedGroupId !== "*" &&
            this.expectedGroupId !== group.GroupId))
      ) {
        // The join already failed or timed out here, but the server went through with it.
        if (!this.expectedGroupId && !this.snapshot.group) this.leaveQuietly();
        return;
      }
      // Membership never lapsed on a restore, so the server still has the user's ignore wait.
      const ignoreWait = restoring && this.snapshot.ignoreWait;
      const away = this.resumingAway;
      const rebuild = this.rebuilding;
      const created = this.expectedGroupId === "*";
      this.resetGroup(false);
      // The server took the session out of its last group to put it here.
      this.leaveOwed = false;
      this.joinedAt = Number.isFinite(time(group.LastUpdatedAt))
        ? time(group.LastUpdatedAt)
        : 0;
      this.update({
        group: { ...group, Participants: group.Participants ?? [] },
        groupState: group.State ?? null,
        ignoreWait,
      });
      // Rejoined after a lost socket by someone who had closed the player: still not watching.
      if (away) void this.stopWatching();
      this.pausedByGroup = group.State === "Paused";
      if (rebuild?.itemIds.length) {
        this.refilling = rebuild;
        this.pausedByGroup = this.quietPause = !!rebuild.playback?.paused;
        void this.refill(rebuild);
      }
      if (!created && group.State === "Idle") this.askForQueue();
      // Watching again: the server was told not to wait while away.
      if (restoring) void this.ignoreWaitOnServer(ignoreWait);
      void this.syncClock();
      return;
    }

    if (update.Type && GROUP_ERRORS[update.Type]) {
      if (
        !unscoped &&
        this.expectedGroupId !== "*" &&
        update.GroupId !== this.expectedGroupId &&
        update.GroupId !== this.snapshot.group?.GroupId
      )
        return;
      this.cancelJoin();
      this.fail(GROUP_ERRORS[update.Type]);
      return;
    }
    const group = this.snapshot.group;
    if (
      update.Type === "NotInGroup" &&
      unscoped &&
      (group || this.expectedGroupId)
    ) {
      this.resetGroup(true);
      return;
    }
    if (!group || !update.GroupId || update.GroupId !== group.GroupId) return;
    switch (update.Type) {
      case "GroupLeft":
      case "NotInGroup":
        this.resetGroup(false);
        break;
      case "GroupUpdate": {
        const next = data as SyncPlayGroup;
        if (next?.GroupId === group.GroupId)
          this.update({
            group: { ...next, Participants: next.Participants ?? [] },
            groupState: next.State ?? this.snapshot.groupState,
          });
        break;
      }
      case "UserJoined":
        if (typeof data === "string")
          this.update({
            group: { ...group, Participants: [...group.Participants, data] },
          });
        break;
      case "UserLeft":
        if (typeof data === "string") {
          // A user can have several sessions in the same group. Remove one.
          const participants = [...group.Participants];
          const index = participants.indexOf(data);
          if (index >= 0) participants.splice(index, 1);
          this.update({ group: { ...group, Participants: participants } });
        }
        break;
      case "StateUpdate": {
        const state = (data as { State?: string } | undefined)?.State;
        if (state && state !== "Waiting")
          this.pausedByGroup = state === "Paused";
        if (state)
          this.update({ groupState: state, group: { ...group, State: state } });
        break;
      }
      case "PlayQueue":
        this.handleQueue(data);
        break;
    }
  };

  /**
   * A server tells whoever joins an idle group nothing of its queue, and has no request for it.
   * Removing no entries changes nothing and is answered with the queue.
   */
  private askForQueue() {
    void this.transport.removePlaylistItems([], false, false).catch(() => {});
  }

  private handleQueue(data: unknown) {
    if (!data || typeof data !== "object") return;
    const queue = data as SyncPlayQueue;
    if (!isValidQueue(queue)) return;
    if (this.queue && time(queue.LastUpdate) < time(this.queue.LastUpdate))
      return;
    // After a Stop, Play resends the unchanged queue; that repeat is the cue to load again.
    const restartsStopped = this.stopped && queue.Reason === "NewPlaylist";
    if (
      this.queue &&
      !restartsStopped &&
      JSON.stringify(this.queue) === JSON.stringify(queue)
    )
      return;
    const previous = this.currentItem()?.PlaylistItemId;
    const firstQueue = !this.queue;
    this.queue = queue;
    if (queue.Playlist.length) this.refilling = null;
    const current = this.currentItem();
    const restarts = RESTART_REASONS.includes(queue.Reason ?? "");
    // First sight of a queue nobody is playing: its entry was stopped before this session came.
    const idleQueue =
      firstQueue && !restarts && this.snapshot.groupState === "Idle";
    if (idleQueue && current) this.stopped = true;
    const restartsPlayback =
      !idleQueue && (previous !== current?.PlaylistItemId || restarts);
    // Appends, reorders and mode changes keep the current decoder and scheduled command valid.
    if (firstQueue || restartsPlayback)
      this.playbackQueueUpdatedAt = time(queue.LastUpdate);
    // A new queue drops a pending command too: an old Stop must not close the new item.
    if (
      this.pendingCommand &&
      time(this.pendingCommand.EmittedAt) < this.playbackQueueUpdatedAt
    )
      this.pendingCommand = null;
    if (
      this.command &&
      time(this.command.EmittedAt) < this.playbackQueueUpdatedAt
    ) {
      this.command = null;
      this.cancelScheduledCommand();
    }
    this.update(queuePatch(queue, current, this.snapshot));
    if (!current) {
      this.cancelScheduledCommand();
      this.queueGeneration++;
      this.loadingPlaylistId = this.readyPlaylistId = null;
      this.launchedPlaylistId = null;
      this.expectedSeek = null;
      this.readyPending = this.readyReportPending = false;
      if (this.readyTimer) clearTimeout(this.readyTimer);
      this.readyTimer = null;
      if (previous && !this.stopped) {
        // Removing the playing item closes the decoder even if its Stop is late. Keep membership.
        this.stopped = true;
        const group = this.snapshot.group;
        if (group)
          this.update({
            groupState: "Idle",
            group: { ...group, State: "Idle" },
          });
        const generation = this.generation;
        void Promise.resolve(this.player?.stop()).catch(() => {
          if (generation === this.generation) this.fail("playback_failed");
        });
      }
      return;
    }
    if (restartsPlayback) {
      this.cancelScheduledCommand();
      this.queueGeneration++;
      this.loadingPlaylistId = null;
      this.launchedPlaylistId = null;
      this.readyPlaylistId = null;
      this.endedPlaylistId = null;
      this.stopped = false;
      this.expectedSeek = ticks(queue.StartPositionTicks);
      this.readyPending = true;
      this.readyReportPending = false;
      if (this.scheduled) clearTimeout(this.scheduled);
      this.scheduled = null;
      if (this.command?.PlaylistItemId !== current.PlaylistItemId)
        this.command = null;
      void this.loadCurrentItem();
    }
    this.flushCommand();
  }

  private async loadCurrentItem() {
    const item = this.currentItem();
    if (
      !this.snapshot.group ||
      this.away ||
      !item ||
      !this.launcher ||
      this.loadingPlaylistId === item.PlaylistItemId ||
      this.launchedPlaylistId === item.PlaylistItemId ||
      this.readyPlaylistId === item.PlaylistItemId
    )
      return;
    this.loadingPlaylistId = item.PlaylistItemId;
    // Readiness clears on seeks and decoder swaps; the entry still needs no relaunch.
    this.launchedPlaylistId = item.PlaylistItemId;
    const generation = this.generation;
    const queueGeneration = this.queueGeneration;
    const startPositionTicks = ticks(this.queue?.StartPositionTicks);
    this.expectedSeek = startPositionTicks;
    this.readyPending = true;
    this.startReadyTimeout();
    try {
      const state = this.player?.getState();
      if (
        !this.player?.reloadOnQueueRestart &&
        state?.itemId === item.ItemId &&
        state.isReady
      ) {
        await this.player?.pause();
        if (
          generation !== this.generation ||
          queueGeneration !== this.queueGeneration
        )
          return;
        await this.player?.seek(startPositionTicks);
        this.notifyReady();
      } else {
        await this.launcher({
          itemId: item.ItemId,
          playlistItemId: item.PlaylistItemId,
          startPositionTicks,
          isCurrent: () =>
            !this.disposed &&
            !this.stopped &&
            generation === this.generation &&
            queueGeneration === this.queueGeneration,
        });
      }
    } catch {
      if (
        generation === this.generation &&
        queueGeneration === this.queueGeneration
      ) {
        this.resetGroup(true);
        this.fail("playback_failed");
        this.leaveQuietly();
      }
    } finally {
      if (
        this.loadingPlaylistId === item.PlaylistItemId &&
        generation === this.generation &&
        queueGeneration === this.queueGeneration
      ) {
        this.loadingPlaylistId = null;
        this.flushCommand();
      }
    }
  }
}
