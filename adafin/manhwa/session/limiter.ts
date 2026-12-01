/**
 * Caps how many requests run at once. The server sets the budget for this
 * app's reading requests (`maxConcurrentRequests`), so it can change while
 * requests wait: a raised limit starts waiting ones at once.
 *
 * The reader needs two more things from it (app-v1-spec §2.5): the page on
 * screen must not queue behind speculative prefetches, so a `high` task skips
 * ahead of every waiting normal one; and leaving a chapter must drop the
 * prefetches still waiting, so a wait can be aborted with a signal.
 */
export type LimiterPriority = "high" | "normal";

export interface LimiterRunOptions {
  priority?: LimiterPriority;
  /** Aborting it while the task still waits rejects without running it. */
  signal?: AbortSignal;
}

/** The task was dropped before it got a slot. */
export class LimiterAbortError extends Error {
  constructor() {
    super("Dropped before it started");
    this.name = "LimiterAbortError";
  }
}

interface Waiter {
  start: () => void;
  high: boolean;
}

export class Limiter {
  #limit: number;
  #running = 0;
  readonly #waiting: Waiter[] = [];

  constructor(limit: number) {
    this.#limit = Math.max(1, Math.floor(limit));
  }

  get limit() {
    return this.#limit;
  }

  /** How many tasks wait for a slot; for tests and diagnostics. */
  get waiting() {
    return this.#waiting.length;
  }

  setLimit(limit: number) {
    this.#limit = Math.max(1, Math.floor(limit));
    this.#drain();
  }

  async run<T>(
    task: () => Promise<T>,
    options: LimiterRunOptions = {},
  ): Promise<T> {
    const { signal } = options;
    if (signal?.aborted) throw new LimiterAbortError();
    if (this.#running >= this.#limit) {
      await this.#wait(options.priority === "high", signal);
    } else {
      this.#running += 1;
    }
    try {
      return await task();
    } finally {
      this.#running -= 1;
      this.#drain();
    }
  }

  #wait(high: boolean, signal: AbortSignal | undefined): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const index = this.#waiting.indexOf(waiter);
        if (index >= 0) this.#waiting.splice(index, 1);
        reject(new LimiterAbortError());
      };
      const waiter: Waiter = {
        high,
        start: () => {
          signal?.removeEventListener?.("abort", onAbort);
          resolve();
        },
      };
      if (high) {
        // Behind the other high ones, ahead of every normal one.
        const firstNormal = this.#waiting.findIndex((entry) => !entry.high);
        if (firstNormal < 0) this.#waiting.push(waiter);
        else this.#waiting.splice(firstNormal, 0, waiter);
      } else {
        this.#waiting.push(waiter);
      }
      signal?.addEventListener?.("abort", onAbort);
    });
  }

  #drain() {
    while (this.#running < this.#limit && this.#waiting.length > 0) {
      this.#running += 1;
      this.#waiting.shift()?.start();
    }
  }
}
