import {
  SYNCPLAY_CLOCK_FAST_INTERVAL_MS,
  SYNCPLAY_CLOCK_FAST_SAMPLES,
  SYNCPLAY_CLOCK_INTERVAL_MS,
  SYNCPLAY_CLOCK_SAMPLES,
  SYNCPLAY_DRIFT_COOLDOWN_MS,
  SYNCPLAY_DRIFT_GRACE_MS,
  SYNCPLAY_DRIFT_THRESHOLD_TICKS,
  SYNCPLAY_READY_TOLERANCE_TICKS,
  SYNCPLAY_SEEK_TOLERANCE_TICKS,
} from "@/constants/SyncPlay";
import { SyncPlayControllerState } from "./controllerState";
import {
  bestClockSample,
  clockSample,
  commandNeedsCorrection,
  estimatePosition,
  isSameCommand,
  SYNCPLAY_COMMANDS,
  ticks,
  time,
} from "./protocol";
import type {
  SyncPlayCommand,
  SyncPlayPlayerAdapter,
  SyncPlayReadyRequest,
} from "./types";

/** Follows the group's playback: the clock, server commands run on time, readiness reported back. */
export abstract class SyncPlayPlaybackSync extends SyncPlayControllerState {
  protected async syncClock() {
    const generation = this.generation;
    if (!this.snapshot.group || !this.connected) return;
    const sent = Date.now();
    try {
      const response = await this.transport.getTime();
      const received = Date.now();
      if (generation !== this.generation || !this.connected || this.disposed)
        return;
      this.measurements.push(clockSample(sent, received, response));
      this.measurements = this.measurements.slice(-SYNCPLAY_CLOCK_SAMPLES);
      const best = bestClockSample(this.measurements);
      this.clockReady = true;
      this.update({ clockOffsetMs: best.offset, pingMs: best.delay / 2 });
      void this.transport.ping(Math.round(best.delay / 2)).catch(() => {});
      this.flushCommand();
      if (this.readyPending) this.notifyReady();
    } catch {
      if (generation !== this.generation) return;
      if (!this.clockReady) this.fail("request_failed");
    } finally {
      if (
        generation === this.generation &&
        this.snapshot.group &&
        !this.disposed
      ) {
        const interval =
          !this.clockReady || this.pingCount++ < SYNCPLAY_CLOCK_FAST_SAMPLES
            ? SYNCPLAY_CLOCK_FAST_INTERVAL_MS
            : SYNCPLAY_CLOCK_INTERVAL_MS;
        this.clockTimer = setTimeout(() => {
          void this.syncClock();
        }, interval);
      }
    }
  }

  handleCommand = (value: unknown) => {
    if (
      this.disposed ||
      !this.snapshot.group ||
      !this.connected ||
      !value ||
      typeof value !== "object"
    )
      return;
    const command = value as SyncPlayCommand;
    if (
      command.GroupId !== this.snapshot.group.GroupId ||
      !SYNCPLAY_COMMANDS.includes(command.Command)
    )
      return;
    if (
      !Number.isFinite(time(command.When)) ||
      !Number.isFinite(time(command.EmittedAt)) ||
      time(command.EmittedAt) < this.joinedAt
    )
      return;
    if (time(command.EmittedAt) < this.playbackQueueUpdatedAt) return;
    const latest = this.pendingCommand ?? this.command;
    if (latest && time(command.EmittedAt) < time(latest.EmittedAt)) return;
    if (
      command.Command !== "Stop" &&
      this.currentItem() &&
      command.PlaylistItemId !== this.currentItem()?.PlaylistItemId
    )
      return;
    if (command.Command === "Stop") {
      // Jellyfin's IdleGroupState sends Stop without StateUpdate: this is the group's idle transition.
      this.update({
        groupState: "Idle",
        group: { ...this.snapshot.group, State: "Idle" },
      });
    }
    if (latest && isSameCommand(latest, command)) {
      // A duplicate may correct an inaccurate Ready report: apply it again when local state differs.
      if (
        this.pendingCommand ||
        this.scheduled ||
        this.nativeScheduled ||
        !this.player
      )
        return;
      if (!commandNeedsCorrection(command, this.player.getState())) {
        if (command.Command === "Seek") this.notifyReady(true);
        return;
      }
    }
    this.pendingCommand = command;
    // A newer command supersedes an earlier scheduled one even while loading.
    this.cancelScheduledCommand();
    this.flushCommand();
  };

  protected flushCommand() {
    const command = this.pendingCommand;
    if (command && time(command.EmittedAt) < this.playbackQueueUpdatedAt) {
      this.pendingCommand = null;
      return;
    }
    if (!command || !this.clockReady || !this.player) return;
    const item = this.currentItem();
    const state = this.player.getState();
    if (
      command.Command !== "Stop" &&
      (!item ||
        (this.player.reloadOnQueueRestart &&
          this.loadingPlaylistId === item.PlaylistItemId) ||
        state.itemId !== item.ItemId ||
        !state.isReady ||
        command.PlaylistItemId !== item.PlaylistItemId)
    )
      return;
    this.pendingCommand = null;
    this.command = command;
    const generation = this.generation;
    const queueGeneration = this.queueGeneration;
    const player = this.player;
    if (player.scheduleCommand) {
      this.nativeScheduled = command;
      void this.applyNativeCommand(
        command,
        player,
        generation,
        queueGeneration,
      );
      return;
    }
    const delay = Math.max(
      0,
      time(command.When) - this.snapshot.clockOffsetMs - Date.now(),
    );
    this.scheduled = setTimeout(() => {
      this.scheduled = null;
      if (
        generation !== this.generation ||
        queueGeneration !== this.queueGeneration ||
        this.command !== command
      )
        return;
      void this.applyCommand(command, generation, queueGeneration);
    }, delay);
  }

  private async applyNativeCommand(
    command: SyncPlayCommand,
    player: SyncPlayPlayerAdapter,
    generation: number,
    queueGeneration: number,
  ) {
    const current = () =>
      generation === this.generation &&
      queueGeneration === this.queueGeneration &&
      this.player === player &&
      this.command === command &&
      this.nativeScheduled === command;
    if (command.Command === "Seek") {
      this.expectedSeek = ticks(command.PositionTicks);
      this.readyPending = true;
      this.readyPlaylistId = null;
      this.startReadyTimeout();
    } else if (command.Command === "Stop") {
      if (this.stopped) {
        this.nativeScheduled = null;
        return;
      }
      this.stopped = true;
      this.readyPending = this.readyReportPending = false;
      this.readyPlaylistId = null;
      if (this.readyTimer) clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
    try {
      await player.scheduleCommand!(
        command,
        time(command.When) - this.snapshot.clockOffsetMs,
      );
      if (!current()) return;
      this.nativeScheduled = null;
      this.commandAppliedAt = Date.now();
      if (command.Command === "Stop") {
        this.stopped = true;
        this.readyPending = this.readyReportPending = false;
        this.readyPlaylistId = null;
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.readyTimer = null;
      } else if (command.Command === "Seek") {
        this.notifyReady();
      } else if (command.Command === "Unpause") {
        this.expectedSeek = null;
      }
    } catch {
      // A cancelled native promise is superseded work; only a current failure leaves.
      if (current()) {
        this.resetGroup(true);
        this.fail("playback_failed");
        this.leaveQuietly();
      }
    }
  }

  private async applyCommand(
    command: SyncPlayCommand,
    generation: number,
    queueGeneration: number,
  ) {
    const player = this.player;
    if (!player) return;
    const current = () =>
      generation === this.generation &&
      queueGeneration === this.queueGeneration &&
      this.player === player &&
      this.command === command;
    this.commandAppliedAt = Date.now();
    try {
      switch (command.Command) {
        case "Stop":
          if (this.stopped) return;
          this.stopped = true;
          this.readyPending = false;
          this.readyReportPending = false;
          this.readyPlaylistId = null;
          if (this.readyTimer) clearTimeout(this.readyTimer);
          this.readyTimer = null;
          await player.stop();
          break;
        case "Unpause": {
          const position = estimatePosition(
            command,
            this.snapshot.clockOffsetMs,
          );
          this.expectedSeek = null;
          if (
            Math.abs(player.getState().positionTicks - position) >
            SYNCPLAY_SEEK_TOLERANCE_TICKS
          )
            await player.seek(position);
          if (current()) await player.resume();
          break;
        }
        case "Pause":
          await player.pause();
          if (
            current() &&
            Math.abs(
              player.getState().positionTicks - ticks(command.PositionTicks),
            ) > SYNCPLAY_SEEK_TOLERANCE_TICKS
          )
            await player.seek(ticks(command.PositionTicks));
          break;
        case "Seek":
          this.expectedSeek = ticks(command.PositionTicks);
          this.readyPending = true;
          this.readyPlaylistId = null;
          this.startReadyTimeout();
          await player.pause();
          if (!current()) return;
          await player.seek(this.expectedSeek);
          if (current()) this.notifyReady();
          break;
      }
    } catch {
      if (current()) {
        this.resetGroup(true);
        this.fail("playback_failed");
        this.leaveQuietly();
      }
    }
  }

  private readinessRequest() {
    const item = this.currentItem();
    const state = this.player?.getState();
    if (
      !this.clockReady ||
      this.stopped ||
      this.away ||
      !this.snapshot.group ||
      !this.connected ||
      !item ||
      !state ||
      state.itemId !== item.ItemId
    )
      return null;
    return {
      When: new Date(Date.now() + this.snapshot.clockOffsetMs).toISOString(),
      PositionTicks: ticks(state.positionTicks),
      IsPlaying: state.isPlaying,
      PlaylistItemId: item.PlaylistItemId,
    };
  }

  private sendReadinessReport(
    kind: "ready" | "buffering",
    request: SyncPlayReadyRequest,
  ) {
    const generation = this.generation;
    const queueGeneration = this.queueGeneration;
    // Jellyfin applies each request as it arrives: a Ready overtaking its Buffering can leave
    // everyone waiting on a resumed decoder, so the transitions go over HTTP in order.
    const report = this.readinessReports.then(async () => {
      if (
        this.disposed ||
        !this.connected ||
        this.stopped ||
        generation !== this.generation ||
        queueGeneration !== this.queueGeneration ||
        request.PlaylistItemId !== this.currentItem()?.PlaylistItemId
      )
        return;
      await this.transport[kind](request);
    });
    this.readinessReports = report.catch(() => {});
    return report;
  }

  /** Any other answer is left to the server's own messages, which this one could be older than. */
  private async askIfPaused() {
    this.quietPause = false;
    const { generation } = this;
    const groupId = this.snapshot.group?.GroupId;
    if (!groupId) return;
    const group = await this.transport.getGroup(groupId).catch(() => undefined);
    if (
      generation === this.generation &&
      group?.State === "Paused" &&
      this.snapshot.groupState === "Waiting"
    )
      this.update({ groupState: "Paused" });
  }

  notifyReady = (force = false) => {
    const request = this.readinessRequest();
    const state = this.player?.getState();
    if (!request || !state?.isReady || state.isBuffering) return;
    this.flushCommand();
    if (this.nativeScheduled?.Command === "Seek") return;
    if (
      this.expectedSeek !== null &&
      Math.abs(request.PositionTicks - this.expectedSeek) >
        SYNCPLAY_READY_TOLERANCE_TICKS
    )
      return;
    if (
      !force &&
      !this.readyPending &&
      !this.reportedBuffering &&
      this.readyPlaylistId === request.PlaylistItemId
    )
      return;
    this.readyPending = this.reportedBuffering = false;
    this.readyPlaylistId = request.PlaylistItemId;
    this.expectedSeek = null;
    this.readyReportPending = true;
    const reportId = ++this.readyReportId;
    this.startReadyTimeout();
    const generation = this.generation;
    const queueGeneration = this.queueGeneration;
    const current = () =>
      generation === this.generation &&
      queueGeneration === this.queueGeneration &&
      reportId === this.readyReportId &&
      !this.stopped;
    void this.sendReadinessReport("ready", request)
      .then(() => {
        if (!current()) return;
        this.readyReportPending = false;
        if (!this.readyPending) {
          if (this.readyTimer) clearTimeout(this.readyTimer);
          this.readyTimer = null;
        }
        if (this.quietPause) void this.askIfPaused();
      })
      .catch(() => {
        if (current()) {
          this.readyReportPending = false;
          this.readyPending = true;
          this.startReadyTimeout();
          this.fail("request_failed");
        }
      });
  };

  notifyBuffering = (isBuffering: boolean) => {
    if (!isBuffering) {
      this.notifyReady();
      return;
    }
    if (
      !this.stopped &&
      (this.scheduled || this.nativeScheduled) &&
      this.player &&
      !this.player.getState().isReady
    ) {
      // An in-place reload must cancel the old native deadline before load() settles it. The
      // replacement decoder keeps the command; a newer server Pause or Seek can supersede it.
      this.pendingCommand = this.command;
      this.cancelScheduledCommand();
    }
    const request = this.readinessRequest();
    if (!request || this.reportedBuffering) return;
    this.reportedBuffering = true;
    this.readyPending = true;
    // Jellyfin re-times the group around a member that stalled and sends the new Unpause to
    // everyone else, so this client's command describes a timeline the group has left.
    if (this.command?.Command === "Unpause")
      this.staleDriftCommand = this.command;
    this.startReadyTimeout();
    const generation = this.generation;
    const queueGeneration = this.queueGeneration;
    void this.sendReadinessReport("buffering", request).catch(() => {
      if (
        generation === this.generation &&
        queueGeneration === this.queueGeneration &&
        !this.stopped
      )
        this.fail("request_failed");
    });
  };

  notifyProgress = () => {
    if (this.readyPending) this.notifyReady();
    const state = this.player?.getState();
    const command = this.command;
    if (
      !state ||
      !command ||
      command.Command !== "Unpause" ||
      command === this.staleDriftCommand ||
      this.scheduled ||
      this.nativeScheduled ||
      !this.snapshot.group ||
      !this.clockReady ||
      !state.isPlaying ||
      !state.isReady ||
      state.isBuffering ||
      this.readyPending ||
      command.PlaylistItemId !== this.currentItem()?.PlaylistItemId ||
      state.itemId !== this.currentItem()?.ItemId
    )
      return;
    const now = Date.now();
    if (
      now - this.commandAppliedAt < SYNCPLAY_DRIFT_GRACE_MS ||
      now - this.lastCorrectionAt < SYNCPLAY_DRIFT_COOLDOWN_MS
    )
      return;
    const target = estimatePosition(command, this.snapshot.clockOffsetMs);
    if (Math.abs(target - state.positionTicks) < SYNCPLAY_DRIFT_THRESHOLD_TICKS)
      return;
    this.lastCorrectionAt = now;
    void Promise.resolve(this.player?.seek(target)).catch(() =>
      this.fail("playback_failed"),
    );
  };

  notifyEnded = (playlistItemId?: string) => {
    const item = this.currentItem();
    const id = item?.PlaylistItemId;
    const state = this.player?.getState();
    if (
      !this.snapshot.group ||
      this.stopped ||
      !id ||
      this.readyPlaylistId !== id ||
      (playlistItemId !== undefined && playlistItemId !== id) ||
      !state?.isReady ||
      state.itemId !== item?.ItemId ||
      this.endedPlaylistId === id
    )
      return;
    this.endedPlaylistId = id;
    const generation = this.generation;
    void this.playbackRequest(() =>
      id === this.currentItem()?.PlaylistItemId
        ? this.snapshot.hasNext
          ? this.transport.next(id)
          : this.transport.stop()
        : Promise.resolve(),
    ).catch(() => {
      if (generation === this.generation && this.endedPlaylistId === id)
        this.endedPlaylistId = null;
    });
  };
}
