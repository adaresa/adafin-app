import {
  SYNCPLAY_JOIN_TIMEOUT_MS,
  SYNCPLAY_RESUME_WINDOW_MS,
} from "@/constants/SyncPlay";
import { SyncPlayPlaybackSync } from "./playbackSync";
import {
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

/**
 * Membership and what the server says about the group: joining, leaving and
 * coming back, the group updates, and the play queue loaded into the player.
 */
export abstract class SyncPlayGroupSync extends SyncPlayPlaybackSync {
  setConnected = (connected: boolean) => {
    if (this.connected === connected || this.disposed) return;
    this.connected = connected;
    this.update({ connected });
    // The leave sent when the socket dropped usually had no network either.
    // With a rejoin pending, resumeGroup() sends it first, in order.
    if (connected && this.leaveOwed && !this.resumable) this.leaveQuietly();
    if (!connected) {
      const wasJoined = !!this.snapshot.group || !!this.expectedGroupId;
      this.rememberForResume();
      // The player adapter is registered for solo playback too, and the
      // socket closes on every backgrounding. Only a group member is paused.
      const wasAway = this.away;
      this.resetGroup(wasJoined && !wasAway);
      if (wasJoined) {
        // Nothing stopped for a member who was not watching.
        if (!wasAway) this.fail("disconnected");
        // The server does not always drop the member with the session at
        // once; a best-effort leave keeps the others from waiting.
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
      // Refresh current info, but never replace a newer websocket update or
      // join another group just because its information was requested.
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

  createGroup = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 64) {
      this.fail("invalid_name");
      throw new Error("Invalid SyncPlay group name");
    }
    await this.operation(async () => {
      await this.settleLeave();
      // The socket may have dropped during the wait.
      this.assertConnected();
      this.beginJoin("*");
      const generation = this.generation;
      try {
        const group = await this.transport.createGroup(trimmed);
        // New servers return the group; older ones reply 204 and send only
        // GroupJoined over the websocket. Both use the same enable path.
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
    const groupId = this.snapshot.group?.GroupId;
    if (groupId)
      this.resumable = { groupId, leftAt: Date.now(), away: this.away };
  }

  /**
   * Leaves because the app can no longer follow the group, not because the
   * user asked: a backgrounded app is suspended as soon as it stops playing
   * and would hold everyone at the next seek.
   */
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

  /** Call when the app is in front and connected again. */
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
    // One attempt per return: a group that is gone reports itself as missing
    // and must not be tried again on every later foregrounding.
    this.resumable = null;
    if (Date.now() - resumable.leftAt > SYNCPLAY_RESUME_WINDOW_MS) return;
    await this.joinGroup(resumable.groupId, resumable.away).catch(() => {});
  };

  /**
   * The player was closed. The user stays a member until Leave: the server
   * stops waiting for this session and the group no longer opens a player here.
   */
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

  /**
   * Back to the group's playback. A join from a member makes the server send
   * the group's whole state again, which then loads like any late join.
   */
  startWatching = async () => {
    const group = this.snapshot.group;
    if (!group || !this.away) return;
    this.assertConnected();
    this.restoring = group.GroupId;
    try {
      // The server goes on not waiting for this session until it has
      // answered: a join that fails leaves no player here to wait for.
      await this.operation(() => this.transport.joinGroup(group.GroupId));
    } catch (error) {
      this.restoring = null;
      throw error;
    }
  };

  /** Playing something for the group is also a way to start watching. */
  private returnToPlayback() {
    if (!this.away) return;
    this.away = false;
    this.update({ watching: true });
    void this.ignoreWaitOnServer(this.snapshot.ignoreWait);
  }

  /**
   * A request that brings this member back. One the server refuses opens no
   * player here, and a server told to wait for this session again would hold
   * everyone at the next seek.
   */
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
      // Quality/track changes replace the decoder without changing the group
      // playlist. Its new paused source must report Ready again so Jellyfin
      // resends the current group command to this participant.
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
        // The join this answers already failed or timed out here, but the
        // server went through with it.
        if (!this.expectedGroupId && !this.snapshot.group) this.leaveQuietly();
        return;
      }
      // Membership never lapsed on a restore, so the user's own choice of
      // ignore wait is still the server's.
      const ignoreWait = restoring && this.snapshot.ignoreWait;
      const away = this.resumingAway;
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
      // Rejoined after a lost socket, by someone who had closed the player:
      // back in the group, and still not watching.
      if (away) void this.stopWatching();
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
        if (state)
          this.update({ groupState: state, group: { ...group, State: state } });
        break;
      }
      case "PlayQueue":
        this.handleQueue(data);
        break;
    }
  };

  private handleQueue(data: unknown) {
    if (!data || typeof data !== "object") return;
    const queue = data as SyncPlayQueue;
    if (!isValidQueue(queue)) return;
    if (this.queue && time(queue.LastUpdate) < time(this.queue.LastUpdate))
      return;
    // Play on an idle group makes the server send the queue again, unchanged
    // down to LastUpdate. After a Stop that repeat is the cue to load again.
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
    const current = this.currentItem();
    const restartsPlayback =
      previous !== current?.PlaylistItemId ||
      RESTART_REASONS.includes(queue.Reason ?? "");
    // Appending, reordering or changing modes advances LastUpdate but keeps
    // the current decoder and already scheduled playback command valid.
    if (firstQueue || restartsPlayback)
      this.playbackQueueUpdatedAt = time(queue.LastUpdate);
    // A command can arrive while clock sync or the decoder is still loading.
    // A new queue drops that work like a scheduled command: an old Stop must
    // not close the new item.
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
        // Clearing/removing the playing item closes the decoder even if its
        // following Stop message is delayed or unavailable. Keep membership.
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
    // Readiness is cleared for seeks and decoder replacement. That does not
    // mean this queue entry needs launching again at its original position.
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
