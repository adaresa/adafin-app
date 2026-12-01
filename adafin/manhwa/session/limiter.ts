/**
 * Caps how many requests run at once. The server sets the budget for this
 * app's reading requests (`maxConcurrentRequests`), so it can change while
 * requests wait: a raised limit starts waiting ones at once.
 *
 * The reader needs two more things from it (app-v1-spec §2.5): the page on
 * screen must not queue behind speculative prefetches, so a `high` task skips
 * ahead of every waiting normal one; and leaving a chapter must drop the
 * prefetches still waiting, so a wait can be aborted with a signal.
 *
 * Offline downloads (§2.6) ask with `low`: they wait behind every reader
 * request, prefetches included, so a running download never slows the page
 * being read.
 */
export type LimiterPriority = "high" | "normal" | "low";

const RANK: Record<LimiterPriority, number> = { high: 0, normal: 1, low: 2 };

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
  rank: number;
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
      await this.#wait(RANK[options.priority ?? "normal"], signal);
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

  #wait(rank: number, signal: AbortSignal | undefined): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const index = this.#waiting.indexOf(waiter);
        if (index >= 0) this.#waiting.splice(index, 1);
        reject(new LimiterAbortError());
      };
      const waiter: Waiter = {
        rank,
        start: () => {
          signal?.removeEventListener?.("abort", onAbort);
          resolve();
        },
      };
      // Behind the waiters of its own rank, ahead of every lower one.
      const firstLower = this.#waiting.findIndex((entry) => entry.rank > rank);
      if (firstLower < 0) this.#waiting.push(waiter);
      else this.#waiting.splice(firstLower, 0, waiter);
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
