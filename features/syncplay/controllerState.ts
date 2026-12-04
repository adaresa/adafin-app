import { SYNCPLAY_READY_TIMEOUT_MS } from "@/constants/SyncPlay";
import { initialSyncPlaySnapshot } from "./protocol";
import type {
  SyncPlayCommand,
  SyncPlayLauncher,
  SyncPlayPlayerAdapter,
  SyncPlayQueue,
  SyncPlaySnapshot,
  SyncPlayTransport,
} from "./types";

/**
 * The controller's state and the plumbing every layer of it uses: snapshot
 * updates, request bookkeeping, the owed leave and the reset on leaving.
 * Layers: this, then playbackSync.ts, groupSync.ts and controller.ts.
 */
export abstract class SyncPlayControllerState {
  protected snapshot = initialSyncPlaySnapshot();
  protected player: SyncPlayPlayerAdapter | null = null;
  protected launcher: SyncPlayLauncher | null = null;
  protected queue: SyncPlayQueue | null = null;
  protected command: SyncPlayCommand | null = null;
  protected pendingCommand: SyncPlayCommand | null = null;
  protected expectedGroupId: string | null = null;
  protected joinedAt = 0;
  protected generation = 0;
  protected queueGeneration = 0;
  protected playbackQueueUpdatedAt = 0;
  protected connected = false;
  protected disposed = false;
  protected clockReady = false;
  protected measurements: { offset: number; delay: number }[] = [];
  protected pingCount = 0;
  protected scheduled: ReturnType<typeof setTimeout> | null = null;
  protected nativeScheduled: SyncPlayCommand | null = null;
  protected clockTimer: ReturnType<typeof setTimeout> | null = null;
  protected joinTimer: ReturnType<typeof setTimeout> | null = null;
  protected readyTimer: ReturnType<typeof setTimeout> | null = null;
  protected loadingPlaylistId: string | null = null;
  protected launchedPlaylistId: string | null = null;
  protected readyPlaylistId: string | null = null;
  protected endedPlaylistId: string | null = null;
  protected expectedSeek: number | null = null;
  protected reportedBuffering = false;
  protected lastCorrectionAt = 0;
  protected commandAppliedAt = 0;
  protected readyPending = false;
  protected readyReportPending = false;
  protected readyReportId = 0;
  protected readinessReports: Promise<void> = Promise.resolve();
  protected playbackRequests: Promise<void> = Promise.resolve();
  protected stopped = false;
  protected pendingOperations = 0;
  /** A leave the server has not confirmed. It may still count this session. */
  protected leaveOwed = false;
  /** The leave in flight, if any. A join waits for it. */
  protected leaving: Promise<void> = Promise.resolve();
  /** The owed leave being settled. Every caller waits for the same one. */
  protected settling: Promise<void> | null = null;
  /**
   * A group this client left without the user asking. Only an explicit leave
   * is final: this one is joined again when the app is back and connected.
   */
  protected resumable: {
    groupId: string;
    leftAt: number;
    away: boolean;
  } | null = null;
  /**
   * The user closed the player and stayed in the group: the server does not
   * wait for this session, and nothing loads or reports until they watch again.
   */
  protected away = false;
  /** The group whose state was asked for again, to start watching. */
  protected restoring: string | null = null;
  /** The rejoin in flight is for a member who was not watching. */
  protected resumingAway = false;
  /** The Unpause this client buffered under: no longer a basis for drift. */
  protected staleDriftCommand: SyncPlayCommand | null = null;

  constructor(
    protected readonly transport: SyncPlayTransport,
    private readonly onChange: (snapshot: SyncPlaySnapshot) => void,
  ) {}

  getSnapshot = (): SyncPlaySnapshot => this.snapshot;

  protected update(patch: Partial<SyncPlaySnapshot>) {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.onChange(this.snapshot);
  }

  clearError = () => this.update({ error: null });

  protected fail(key: string) {
    this.update({ error: key });
  }

  protected assertConnected() {
    if (this.disposed || !this.connected) {
      this.fail("disconnected");
      throw new Error("SyncPlay disconnected");
    }
  }

  protected async operation<T>(work: () => Promise<T>): Promise<T> {
    this.assertConnected();
    const generation = this.generation;
    this.pendingOperations++;
    this.update({ busy: true, error: null });
    try {
      return await work();
    } catch (error) {
      if (generation === this.generation) this.fail("request_failed");
      throw error;
    } finally {
      if (generation === this.generation) {
        this.pendingOperations = Math.max(0, this.pendingOperations - 1);
        this.update({
          busy: this.pendingOperations > 0 || !!this.expectedGroupId,
        });
      }
    }
  }

  /**
   * A member the server still counts never reports Ready, and the group
   * waits on it at every seek. A leave stays owed until the server has it.
   */
  protected sendLeave() {
    const leave = this.requestLeave();
    this.leaving = leave.catch(() => {});
    return leave;
  }

  /**
   * Before a join, and wherever the session is known to be outside a group:
   * a leave that reached the server after the join would take the session
   * out of the group it has just entered.
   */
  protected settleLeave() {
    // One leave for every caller: the list reloading as the sheet opens and
    // a join tapped right behind it would otherwise each send their own.
    this.settling ??= (async () => {
      await this.leaving;
      if (this.leaveOwed && !this.snapshot.group && !this.expectedGroupId)
        await this.sendLeave().catch(() => {});
    })().finally(() => {
      this.settling = null;
    });
    return this.settling;
  }

  private async requestLeave() {
    const sentConnected = this.connected;
    try {
      await this.transport.leaveGroup();
      this.leaveOwed = false;
    } catch (error) {
      // The server moves a session that joins: once in a group again, the
      // leave that failed has nothing left to undo.
      if (this.snapshot.group) throw error;
      this.leaveOwed = true;
      // Sent as the socket dropped and failed only after it came back: the
      // reconnect has passed, so nothing else would repeat this one.
      if (!sentConnected && this.connected && !this.disposed)
        this.leaveQuietly();
      throw error;
    }
  }

  protected leaveQuietly() {
    void this.sendLeave().catch(() => {});
  }

  protected cancelJoin() {
    this.expectedGroupId = null;
    this.resumingAway = false;
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.joinTimer = null;
    this.update({ busy: this.pendingOperations > 0 });
  }

  protected resetGroup(pause: boolean) {
    this.cancelScheduledCommand();
    this.generation++;
    // Old in-flight HTTP work no longer belongs to this membership and must
    // neither hold its controls busy nor decrement a later group's counter.
    this.pendingOperations = 0;
    this.queueGeneration++;
    this.cancelJoin();
    if (this.scheduled) clearTimeout(this.scheduled);
    if (this.clockTimer) clearTimeout(this.clockTimer);
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.scheduled = this.clockTimer = this.readyTimer = null;
    this.queue = null;
    this.playbackQueueUpdatedAt = 0;
    this.command = this.pendingCommand = null;
    this.staleDriftCommand = null;
    this.away = false;
    this.restoring = null;
    this.loadingPlaylistId = this.readyPlaylistId = null;
    this.launchedPlaylistId = null;
    this.endedPlaylistId = null;
    this.expectedSeek = null;
    this.readyPending = this.reportedBuffering = false;
    this.readyReportPending = false;
    this.readyReportId++;
    // A timed-out request from a departed group must not hold a new
    // membership's readiness queue. Old queued callbacks keep their guards.
    this.readinessReports = Promise.resolve();
    this.playbackRequests = Promise.resolve();
    this.stopped = false;
    this.clockReady = false;
    this.measurements = [];
    this.pingCount = 0;
    this.joinedAt = 0;
    if (pause && this.player)
      void Promise.resolve(this.player.pause()).catch(() => {});
    this.update({
      group: null,
      groupState: null,
      playlist: [],
      playingItemIndex: -1,
      currentPlaylistItemId: null,
      repeatMode: "RepeatNone",
      shuffleMode: "Sorted",
      ignoreWait: false,
      watching: true,
      hasNext: false,
      hasPrevious: false,
      clockOffsetMs: 0,
      pingMs: 0,
    });
  }

  protected currentItem() {
    return this.queue?.Playlist[this.queue.PlayingItemIndex] ?? null;
  }

  protected startReadyTimeout() {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    const generation = this.generation;
    this.readyTimer = setTimeout(() => {
      if (
        generation !== this.generation ||
        (!this.readyPending && !this.readyReportPending)
      )
        return;
      this.resetGroup(true);
      this.fail("playback_failed");
      this.leaveQuietly();
    }, SYNCPLAY_READY_TIMEOUT_MS);
  }

  protected cancelScheduledCommand() {
    if (this.scheduled) clearTimeout(this.scheduled);
    this.scheduled = null;
    this.nativeScheduled = null;
    this.player?.cancelScheduledCommands?.();
  }

  protected async playbackRequest(work: () => Promise<void>) {
    this.assertConnected();
    if (!this.snapshot.group) return;
    const generation = this.generation;
    // Explicit actions can arrive rapidly (queue edits, mode toggles, seeks).
    // Send them in user order; a rejected action must not block later ones.
    const request = this.playbackRequests
      .catch(() => {})
      .then(async () => {
        if (generation !== this.generation || !this.snapshot.group) return;
        await work();
      });
    this.playbackRequests = request.catch(() => {});
    await this.operation(() => request);
  }
}
