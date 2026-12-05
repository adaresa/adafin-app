// Page images go to the disk cache only, through the shared limiter, once per
// chapter; only pages near the viewport are ever decoded.
import type {
  Limiter,
  LimiterPriority,
} from "@/features/manhwa/session/limiter";

/** True when the image is in the disk cache. */
export type FetchToCache = (url: string) => Promise<boolean>;

/** `dropped`: cancelled before it got a slot, so nothing is known about it. */
export type LoadResult = "cached" | "failed" | "dropped";

interface Entry {
  promise: Promise<LoadResult>;
  controller: AbortController;
  priority: LimiterPriority;
  started: boolean;
  result?: "cached" | "failed";
}

export class PageLoader {
  readonly #limiter: Limiter;
  readonly #fetch: FetchToCache;
  readonly #entries = new Map<string, Entry>();
  #closed = false;

  constructor(limiter: Limiter, fetchToCache: FetchToCache) {
    this.#limiter = limiter;
    this.#fetch = fetchToCache;
  }

  /**
   * Never rejects. Only a `high` ask retries a failed page, so prefetches
   * scrolling past a broken page do not hammer it.
   */
  load(url: string, priority: LimiterPriority = "normal"): Promise<LoadResult> {
    if (this.#closed) return Promise.resolve("dropped");
    const existing = this.#entries.get(url);
    if (existing) {
      if (existing.result === "cached") return existing.promise;
      if (existing.result === "failed") {
        if (priority === "normal") return existing.promise;
      } else if (
        priority === "high" &&
        existing.priority === "normal" &&
        !existing.started
      ) {
        // A prefetch is still queued for it: take its place at the front.
        existing.controller.abort();
      } else {
        return existing.promise;
      }
    }
    return this.#start(url, priority);
  }

  #start(url: string, priority: LimiterPriority): Promise<LoadResult> {
    const controller = new AbortController();
    const entry: Entry = {
      controller,
      priority,
      started: false,
      promise: Promise.resolve("dropped"),
    };
    entry.promise = this.#limiter
      .run(
        async (): Promise<LoadResult> => {
          entry.started = true;
          if (this.#closed) return "dropped";
          return (await this.#fetch(url).catch(() => false))
            ? "cached"
            : "failed";
        },
        { priority, signal: controller.signal },
      )
      // Only a wait aborted before its turn rejects (LimiterAbortError).
      .catch((): LoadResult => "dropped")
      .then((result) => {
        // A replaced entry must not overwrite the one that took its place.
        if (this.#entries.get(url) === entry) {
          if (result === "dropped") this.#entries.delete(url);
          else entry.result = result;
        }
        return result;
      });
    this.#entries.set(url, entry);
    return entry.promise;
  }

  isCached(url: string): boolean {
    return this.#entries.get(url)?.result === "cached";
  }

  forget(url: string) {
    const entry = this.#entries.get(url);
    if (entry && entry.result !== undefined) this.#entries.delete(url);
  }

  cancelWaiting() {
    for (const entry of this.#entries.values()) {
      if (!entry.started) entry.controller.abort();
    }
  }

  /** Drops every waiting fetch; later asks resolve "dropped" at once. */
  close() {
    this.#closed = true;
    this.cancelWaiting();
  }
}
