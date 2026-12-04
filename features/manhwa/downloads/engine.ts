/**
 * Downloads queued chapters page by page, through the same `/manhwa/*` gate
 * and session as the reader. No server endpoint of its own.
 *
 * - One chapter at a time, oldest queued first; within it, up to the
 *   server's `maxConcurrentRequests` pages at once, each through the shared
 *   limiter at its lowest priority, so the reader always goes first.
 * - Pages land in the chapter's partial folder; a page already there is
 *   skipped, so a paused, killed or failed chapter resumes where it stopped.
 *   Every page must be a non-empty image; the chapter is committed (manifest,
 *   then one rename) only when every page is.
 * - Network errors and 5xx are retried with the reader's budget (about two
 *   minutes); a 401 renews the session once; 403 and 404 fail the chapter
 *   with the reason shown and a Retry. When the network, the Wi-Fi rule, the
 *   session or the user's Pause stops it, the chapter goes back to the queue
 *   instead (`Blocker`), and starts again when kicked.
 * - Everything the engine touches comes through `EngineDeps`, so it runs in
 *   tests without a device.
 */
import { MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES } from "@/constants/Manhwa";
import {
  expectedBytes,
  pageRetryDelay,
  type ReaderPage,
  sourcePageCount,
} from "@/features/manhwa/reader/pages";
import type { ChapterFiles } from "./chapterFiles";
import type {
  DownloadIndex,
  DownloadJob,
  DownloadRecord,
  FailReason,
} from "./downloadIndex";
import { buildManifest, pageFileName } from "./manifest";

/** Why the queue is not running now. */
export type Blocker =
  | "signed_out"
  /** No network. */
  | "offline"
  /** On cellular (or a metered network) and cellular downloads are off. */
  | "wifi_only"
  /** No ready reading session (still connecting, or refused). */
  | "no_session"
  /** The user paused all downloads. */
  | "paused";

/** What one failed request means for the download. */
export type RequestOutcome =
  | { kind: "retry"; retryAfterMs?: number; invalid?: boolean }
  | { kind: "renew" }
  | { kind: "fail"; reason: FailReason };

export interface EngineDeps {
  index: DownloadIndex;
  files: Pick<
    ChapterFiles,
    | "hasPartialPage"
    | "partialPageUri"
    | "checkPage"
    | "partialPageSize"
    | "commit"
    | "remove"
    | "removePartial"
    | "freeBytes"
  >;
  /** The signed-in account, or undefined when signed out. */
  owner(): string | undefined;
  blocker(): Blocker | undefined;
  /** The chapter's page list from the server. */
  fetchPages(bookId: string, signal: AbortSignal): Promise<ReaderPage[]>;
  /** Downloads one page to a file. Rejects on any non-2xx answer. */
  downloadPage(url: string, uri: string, signal: AbortSignal): Promise<void>;
  /** After a 401: lets the session renew itself; true when a retry may pass. */
  renewSession(url: string): Promise<boolean>;
  classifyPagesError(error: unknown): RequestOutcome;
  classifyPageError(error: unknown): RequestOutcome;
  /** Where the chapter's image list is asked for (checked after a 401). */
  pagesUrl(bookId: string): string;
  /** Where one image of the chapter's list is fetched. */
  pageUrl(bookId: string, page: ReaderPage): string;
  /** Pages downloaded at once: the server's request budget. */
  concurrency(): number;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  now(): Date;
  /** Told once a chapter is committed (the series cover is fetched then). */
  onCommitted?(record: DownloadRecord): void;
  spaceMarginBytes?: number;
}

export interface DownloadProgress {
  done: number;
  total: number;
  /**
   * Bytes of the pages done and of all of them, from the page list's sizes
   * (Downloads' speed). Absent while the list has not loaded, or when the
   * server gives no size for a page.
   */
  bytes?: { done: number; total: number };
}

class JobFailure extends Error {
  constructor(readonly reason: FailReason) {
    super(`Download failed: ${reason}`);
  }
}

/** Something outside the chapter stopped it; it goes back to the queue. */
class JobPaused extends Error {}

class InvalidPage extends Error {}

const PAUSE = "pause";
const CANCEL = "cancel";
/** One chapter held by the user: it stays out of the queue until resumed. */
const HOLD = "hold";

const abortError = (signal: AbortSignal) =>
  signal.reason instanceof Error ? signal.reason : new Error("Aborted");

/** Status code from an expo-file-system download rejection, if it names one. */
export const downloadErrorStatus = (error: unknown): number | undefined => {
  const message = error instanceof Error ? error.message : String(error);
  const match = /(?:status:?|HTTP)\s*(\d{3})/i.exec(message);
  return match ? Number(match[1]) : undefined;
};

/** A page download's rejection: by status where it names one. */
export const classifyStatus = (status: number | undefined): RequestOutcome => {
  if (status === 401) return { kind: "renew" };
  if (status === 403) return { kind: "fail", reason: "forbidden" };
  if (status === 404 || status === 410) return { kind: "fail", reason: "gone" };
  // The server cannot read the chapter (chapter_unreadable): asking
  // again gets the same answer.
  if (status === 422) return { kind: "fail", reason: "failed" };
  // Network errors, timeouts, 408, 429 and 5xx: worth another try.
  return { kind: "retry" };
};

const keyOf = (owner: string, bookId: string) => `${owner}|${bookId}`;

interface Running {
  key: string;
  owner: string;
  bookId: string;
  controller: AbortController;
  settled: Promise<void>;
}

export class DownloadEngine {
  readonly #deps: EngineDeps;
  readonly #progress = new Map<string, DownloadProgress>();
  readonly #listeners = new Set<() => void>();
  #running: Running | null = null;
  #pumping = false;
  #again = false;
  #blocker: Blocker | undefined;
  #version = 0;

  constructor(deps: EngineDeps) {
    this.#deps = deps;
    this.#recover();
  }

  /** Bumped by progress and blocker changes, for useSyncExternalStore. */
  get version() {
    return this.#version;
  }

  /** Why the queue is waiting, when it is. */
  get blocker(): Blocker | undefined {
    return this.#blocker;
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  progress(owner: string, bookId: string): DownloadProgress | undefined {
    return this.#progress.get(keyOf(owner, bookId));
  }

  /**
   * Queues chapters of the signed-in account, in the order given. A chapter
   * already queued, downloading or downloaded (and current) is left alone; a
   * failed one is queued again; a stale one downloads its new edition while
   * the old copy stays readable.
   */
  enqueue(
    owner: string,
    chapters: readonly Omit<DownloadRecord, "owner">[],
  ): number {
    const base = this.#deps.now().getTime();
    let queued = 0;
    chapters.forEach((chapter, index) => {
      const queuedAt = new Date(base + index).toISOString();
      this.#deps.index.update(owner, chapter.bookId, (current) => {
        if (current?.job && current.job.state !== "failed") return current;
        if (current?.copy && !current.stale) return current;
        if (current?.stale) {
          // Pages of the old edition must not be mixed into the new one.
          this.#deps.files.removePartial(owner, chapter.bookId);
        }
        queued += 1;
        return {
          ...current,
          ...chapter,
          owner,
          ...(current?.copy ? { copy: current.copy } : {}),
          ...(current?.serverProgress
            ? { serverProgress: current.serverProgress }
            : {}),
          job: {
            state: "queued",
            queuedAt,
            // The partial folder's tiles stay usable unless it was cleared.
            ...(current?.job?.version && !current.stale
              ? { version: current.job.version }
              : {}),
          },
        };
      });
    });
    if (queued > 0) this.kick();
    return queued;
  }

  /** A failed chapter back in the queue, at its end. */
  retry(owner: string, bookId: string) {
    this.#setJob(owner, bookId, (job) =>
      job?.state === "failed"
        ? {
            state: "queued",
            queuedAt: this.#deps.now().toISOString(),
            ...(job.version ? { version: job.version } : {}),
          }
        : job,
    );
    this.kick();
  }

  /**
   * Holds one chapter: a running one stops (its pages so far stay) and a
   * queued one is passed by, until `resume`. A failed or finished chapter
   * has nothing to hold.
   */
  async pause(owner: string, bookId: string): Promise<void> {
    const running = this.#running;
    if (running?.key === keyOf(owner, bookId)) {
      running.controller.abort(new Error(HOLD));
      await running.settled;
    } else {
      this.#setJob(owner, bookId, (job) =>
        job?.state === "queued" ? { ...job, state: "paused" } : job,
      );
    }
    this.kick();
  }

  /** A held chapter back in the queue, in its old place. */
  resume(owner: string, bookId: string) {
    this.#setJob(owner, bookId, (job) =>
      job?.state === "paused" ? { ...job, state: "queued" } : job,
    );
    this.kick();
  }

  /** Every held chapter of the account back in the queue. */
  resumeAll(owner: string) {
    for (const record of this.#deps.index.forOwner(owner)) {
      if (record.job?.state === "paused") this.resume(owner, record.bookId);
    }
  }

  /** Every failed chapter of the account back in the queue. */
  retryAll(owner: string) {
    for (const record of this.#deps.index.forOwner(owner)) {
      if (record.job?.state === "failed") this.retry(owner, record.bookId);
    }
  }

  /**
   * Stops a chapter's download if it runs and deletes the chapter: its copy,
   * its partial pages and its record.
   */
  async remove(owner: string, bookId: string): Promise<void> {
    await this.#cancel(owner, bookId);
    this.#deps.files.remove(owner, bookId);
    this.#deps.index.remove(owner, bookId);
  }

  /**
   * Stops the running chapter and puts it back in the queue; for Pause all,
   * sign-out and an account switch. Kick to start again.
   */
  async stop(): Promise<void> {
    const running = this.#running;
    if (!running) return;
    running.controller.abort(new Error(PAUSE));
    await running.settled;
  }

  /** Starts the queue when it can run and is not running already. */
  kick() {
    void this.#pump();
  }

  async #cancel(owner: string, bookId: string) {
    const running = this.#running;
    if (running?.key === keyOf(owner, bookId)) {
      running.controller.abort(new Error(CANCEL));
      await running.settled;
    }
  }

  /** The app was killed mid-download: those chapters are queued again. */
  #recover() {
    for (const record of this.#deps.index.all()) {
      if (record.job?.state === "downloading") {
        this.#setJob(record.owner, record.bookId, (job) =>
          job ? { ...job, state: "queued" } : job,
        );
      }
    }
  }

  #emit() {
    this.#version += 1;
    for (const listener of this.#listeners) listener();
  }

  #setBlocker(blocker: Blocker | undefined) {
    if (this.#blocker === blocker) return;
    this.#blocker = blocker;
    this.#emit();
  }

  #setProgress(key: string, progress: DownloadProgress | undefined) {
    if (progress) this.#progress.set(key, progress);
    else this.#progress.delete(key);
    this.#emit();
  }

  #setJob(
    owner: string,
    bookId: string,
    change: (job: DownloadJob | undefined) => DownloadJob | undefined,
  ) {
    this.#deps.index.update(owner, bookId, (current) => {
      if (!current) return current;
      const job = change(current.job);
      if (job === current.job) return current;
      const next = { ...current, job };
      if (!job) delete next.job;
      return next;
    });
  }

  #nextQueued(owner: string): DownloadRecord | undefined {
    return this.#deps.index
      .forOwner(owner)
      .filter((record) => record.job?.state === "queued")
      .sort(
        (a, b) =>
          Date.parse(a.job?.queuedAt ?? "") -
            Date.parse(b.job?.queuedAt ?? "") || a.numberSort - b.numberSort,
      )[0];
  }

  async #pump(): Promise<void> {
    if (this.#pumping) {
      this.#again = true;
      return;
    }
    this.#pumping = true;
    try {
      do {
        this.#again = false;
        for (;;) {
          const owner = this.#deps.owner();
          const blocker = owner ? this.#deps.blocker() : "signed_out";
          const next = owner ? this.#nextQueued(owner) : undefined;
          // A blocker only matters while something waits.
          this.#setBlocker(next ? blocker : undefined);
          if (!owner || !next || blocker) break;
          // A stopped chapter is back in the queue; the next turn shows what
          // stopped it (the blocker) or goes on with the queue (a removal).
          await this.#start(owner, next);
        }
      } while (this.#again);
    } finally {
      this.#pumping = false;
    }
  }

  #start(owner: string, record: DownloadRecord) {
    const controller = new AbortController();
    let resolveSettled = () => {};
    const settled = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    const key = keyOf(owner, record.bookId);
    this.#running = {
      key,
      owner,
      bookId: record.bookId,
      controller,
      settled,
    };
    return this.#run(owner, record, controller.signal).finally(() => {
      this.#running = null;
      this.#setProgress(key, undefined);
      resolveSettled();
    });
  }

  /** "stopped" when the queue should wait for a kick before going on. */
  async #run(
    owner: string,
    record: DownloadRecord,
    signal: AbortSignal,
  ): Promise<"next" | "stopped"> {
    const { bookId } = record;
    const key = keyOf(owner, bookId);
    const deps = this.#deps;
    this.#setJob(owner, bookId, (job) =>
      job ? { ...job, state: "downloading" } : job,
    );
    this.#setProgress(key, { done: 0, total: record.pagesCount });

    try {
      const pages = await this.#withRetry(
        signal,
        () => deps.fetchPages(bookId, signal),
        deps.classifyPagesError,
        deps.pagesUrl(bookId),
      );
      if (pages.length === 0) throw new JobFailure("gone");

      // Tiles belong to one version of the chapter: tiles left from
      // another (the file was replaced while this one waited) are dropped.
      const version = pages[0]?.version;
      if (deps.index.get(owner, bookId)?.job?.version !== version) {
        deps.files.removePartial(owner, bookId);
        this.#setJob(owner, bookId, (job) => {
          if (!job) return job;
          const next = { ...job };
          if (version) next.version = version;
          else delete next.version;
          return next;
        });
      }

      const todo = pages.filter(
        (page) => !deps.files.hasPartialPage(owner, bookId, pageFileName(page)),
      );
      const needed = todo.reduce((sum, page) => sum + (page.sizeBytes ?? 0), 0);
      const expected = todo.reduce((sum, page) => sum + expectedBytes(page), 0);
      const margin =
        deps.spaceMarginBytes ?? MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES;
      if (deps.files.freeBytes() < expected + margin) {
        throw new JobFailure("no_space");
      }

      let done = pages.length - todo.length;
      const sized = pages.every((page) => (page.sizeBytes ?? 0) > 0);
      const bytesTotal = pages.reduce((sum, p) => sum + (p.sizeBytes ?? 0), 0);
      let bytesDone = bytesTotal - needed;
      const progressNow = (): DownloadProgress => ({
        done,
        total: pages.length,
        ...(sized ? { bytes: { done: bytesDone, total: bytesTotal } } : {}),
      });
      this.#setProgress(key, progressNow());
      await this.#downloadPages(owner, bookId, todo, signal, (page) => {
        done += 1;
        bytesDone += page.sizeBytes ?? 0;
        this.#setProgress(key, progressNow());
      });

      if (signal.aborted) throw abortError(signal);
      const downloadedAt = deps.now().toISOString();
      // Source pages, not images: tall pages are cut into tiles.
      const pagesCount = sourcePageCount(pages);
      const current = deps.index.get(owner, bookId) ?? record;
      const manifest = buildManifest(
        {
          bookId,
          seriesId: current.seriesId,
          seriesTitle: current.seriesTitle,
          number: current.number,
          numberSort: current.numberSort,
          pagesCount,
          ...(version ? { chapterVersion: version } : {}),
          downloadedAt,
        },
        pages,
        (file) => deps.files.partialPageSize(owner, bookId, file),
      );
      deps.files.commit(owner, bookId, manifest);
      const committed = deps.index.update(owner, bookId, (latest) => {
        if (!latest) return latest;
        const next: DownloadRecord = {
          ...latest,
          pagesCount,
          stale: false,
          copy: {
            pagesCount,
            ...(version ? { version } : {}),
            sizeBytes: manifest.sizeBytes,
            downloadedAt,
          },
        };
        delete next.job;
        return next;
      });
      if (committed) deps.onCommitted?.(committed);
      return "next";
    } catch (error) {
      if (signal.aborted) {
        // Cancelled: `remove` deletes the record. Paused: back to the queue.
        // Held: out of it until resumed.
        const why = (signal.reason as Error | undefined)?.message;
        if (why === PAUSE || why === HOLD) {
          this.#setJob(owner, bookId, (job) =>
            job ? { ...job, state: why === HOLD ? "paused" : "queued" } : job,
          );
        }
        return "stopped";
      }
      if (error instanceof JobPaused) {
        this.#setJob(owner, bookId, (job) =>
          job ? { ...job, state: "queued" } : job,
        );
        return "stopped";
      }
      const reason = error instanceof JobFailure ? error.reason : "failed";
      this.#setJob(owner, bookId, (job) =>
        job ? { ...job, state: "failed", reason } : job,
      );
      return "next";
    }
  }

  /**
   * The pages, `concurrency()` at a time. The first page that fails for good
   * stops the others, and its reason is the chapter's.
   */
  async #downloadPages(
    owner: string,
    bookId: string,
    pages: readonly ReaderPage[],
    signal: AbortSignal,
    onPage: (page: ReaderPage) => void,
  ) {
    const deps = this.#deps;
    const inner = new AbortController();
    const forward = () => inner.abort(signal.reason);
    if (signal.aborted) forward();
    signal.addEventListener?.("abort", forward);
    let next = 0;
    let firstError: unknown;

    const worker = async () => {
      while (next < pages.length && !inner.signal.aborted) {
        const page = pages[next++];
        const url = deps.pageUrl(bookId, page);
        await this.#withRetry(
          inner.signal,
          async () => {
            const uri = deps.files.partialPageUri(
              owner,
              bookId,
              pageFileName(page),
            );
            await deps.downloadPage(url, uri, inner.signal);
            if (!(await deps.files.checkPage(uri))) throw new InvalidPage();
          },
          (error) =>
            error instanceof InvalidPage
              ? { kind: "retry", invalid: true }
              : deps.classifyPageError(error),
          url,
        );
        onPage(page);
      }
    };

    const workers = Array.from(
      { length: Math.max(1, Math.min(deps.concurrency(), pages.length)) },
      () =>
        worker().catch((error) => {
          // The first real reason wins over the aborts it causes.
          if (firstError === undefined && !inner.signal.aborted) {
            firstError = error;
          }
          inner.abort(new Error(CANCEL));
        }),
    );
    try {
      await Promise.all(workers);
    } finally {
      signal.removeEventListener?.("abort", forward);
    }
    if (signal.aborted) throw abortError(signal);
    if (firstError !== undefined) throw firstError;
  }

  /** One request with the download's retry rules. */
  async #withRetry<T>(
    signal: AbortSignal,
    attempt: () => Promise<T>,
    classify: (error: unknown) => RequestOutcome,
    url: string,
  ): Promise<T> {
    const deps = this.#deps;
    let tries = 0;
    let renewed = false;
    for (;;) {
      try {
        return await attempt();
      } catch (error) {
        if (signal.aborted) throw abortError(signal);
        const outcome = classify(error);
        if (outcome.kind === "fail") throw new JobFailure(outcome.reason);
        if (outcome.kind === "renew") {
          if (!renewed) {
            renewed = true;
            if (await deps.renewSession(url)) continue;
          }
          if (deps.blocker()) throw new JobPaused();
          throw new JobFailure("failed");
        }
        // Lost the network, Wi-Fi or the session meanwhile: wait for it
        // rather than spending the retries.
        if (deps.blocker()) throw new JobPaused();
        const delay = pageRetryDelay(tries);
        tries += 1;
        if (delay === undefined) {
          throw new JobFailure(outcome.invalid ? "invalid" : "unavailable");
        }
        await deps.sleep(Math.max(delay, outcome.retryAfterMs ?? 0), signal);
        if (signal.aborted) throw abortError(signal);
      }
    }
  }
}
