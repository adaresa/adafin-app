/**
 * Loads a chapter's page images into the disk cache, through the app's
 * request budget (app-v1-spec §2.5):
 *
 * - every page fetch takes a slot of the shared limiter, so the reader never
 *   runs more than the server's `maxConcurrentRequests`;
 * - the page on screen asks with high priority and skips ahead of waiting
 *   prefetches; a prefetch still waiting for that page is dropped for it;
 * - each page is fetched once per chapter: a second ask shares the first;
 * - closing the reader, or the app going to the background, drops every fetch
 *   still waiting for a slot. A dropped page is not a failed one: asked again,
 *   it is fetched again.
 *
 * The images go to the disk cache only. The page on screen then draws from
 * there, so only pages near the viewport are ever decoded.
 */
import type {
  Limiter,
  LimiterPriority,
} from "@/features/manhwa/session/limiter";

/** Fetches one image into the disk cache; true when it is there. */
export type FetchToCache = (url: string) => Promise<boolean>;

/** `dropped`: cancelled before it got a slot, so nothing is known about it. */
export type LoadResult = "cached" | "failed" | "dropped";

interface Entry {
  promise: Promise<LoadResult>;
  controller: AbortController;
  priority: LimiterPriority;
  started: boolean;
  /** Undefined while pending. */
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
   * Resolves once the image is in the disk cache, the fetch failed, or it was
   * dropped before its turn. Never rejects.
   *
   * A `high` ask retries a page that failed before; a `normal` one (a
   * prefetch) leaves a failed page alone, so scrolling past a broken page does
   * not hammer it: the page's own retries decide when to ask again.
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

  /** Whether the image is known to be in the disk cache. */
  isCached(url: string): boolean {
    return this.#entries.get(url)?.result === "cached";
  }

  /** Forgets a cached page, so the next ask fetches it again. */
  forget(url: string) {
    const entry = this.#entries.get(url);
    if (entry && entry.result !== undefined) this.#entries.delete(url);
  }

  /** Drops every fetch still waiting for a slot; the app went to the background. */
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
