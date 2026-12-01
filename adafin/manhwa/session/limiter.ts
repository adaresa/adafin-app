/**
 * Caps how many requests run at once. The server sets the budget for this
 * app's reading requests (`maxConcurrentRequests`), so it can change while
 * requests wait: a raised limit starts waiting ones at once.
 */
export class Limiter {
  #limit: number;
  #running = 0;
  readonly #waiting: (() => void)[] = [];

  constructor(limit: number) {
    this.#limit = Math.max(1, Math.floor(limit));
  }

  get limit() {
    return this.#limit;
  }

  setLimit(limit: number) {
    this.#limit = Math.max(1, Math.floor(limit));
    this.#drain();
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.#running >= this.#limit) {
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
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

  #drain() {
    while (this.#running < this.#limit && this.#waiting.length > 0) {
      this.#running += 1;
      this.#waiting.shift()?.();
    }
  }
}
