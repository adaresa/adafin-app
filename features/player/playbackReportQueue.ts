import { PLAYBACK_REPORT_TIMEOUT_MS } from "@/constants/Playback";

type ReportKind = "start" | "progress" | "final-progress" | "stop";

// Jellyfin keeps one playback state per device, across sessions: reports keep their order.
export class NativePlaybackReportQueue {
  private tail: Promise<void> = Promise.resolve();
  private closedSessions = new WeakSet<object>();
  private waiting = 0;
  private latestProgress = new WeakMap<object, object>();

  constructor(private readonly timeoutMs = PLAYBACK_REPORT_TIMEOUT_MS) {}

  // Cancelled on timeout: a late request could put an older state back.
  private bounded(report: (signal: AbortSignal) => Promise<unknown>) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      report(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Playback report timed out"));
        }, this.timeoutMs);
      }),
    ]).finally(() => clearTimeout(timer));
  }

  closeSession(session: object) {
    this.closedSessions.add(session);
  }

  enqueue<T extends object>(
    session: object,
    kind: ReportKind,
    snapshot: T,
    report: (snapshot: T, signal: AbortSignal) => Promise<unknown>,
  ): Promise<void> {
    // Copied before a later tick can change the session's fields.
    const payload = { ...snapshot };
    if (kind === "stop") this.closeSession(session);
    const queuedBehindAnother = this.waiting > 0;
    this.waiting++;
    if (kind === "progress") this.latestProgress.set(session, payload);
    const request = this.tail.then(async () => {
      try {
        if (kind === "progress") {
          if (this.closedSessions.has(session)) return;
          // Behind a server that stopped answering, only the newest position is worth sending.
          if (
            queuedBehindAnother &&
            this.latestProgress.get(session) !== payload
          )
            return;
        }
        await this.bounded((signal) => report(payload, signal));
      } finally {
        this.waiting--;
      }
    });
    this.tail = request.catch(() => {});
    return request;
  }
}
