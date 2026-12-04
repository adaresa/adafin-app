/**
 * Downloads queued chapters through the reader's session and limiter, at the
 * lowest priority so the reader goes first. One chapter at a time, oldest
 * queued first, up to the server's `maxConcurrentRequests` pages at once.
 * Pages already in the partial folder are skipped, so a stopped chapter
 * resumes; it is committed (manifest, then one rename) only when every page is
 * a non-empty image. A `Blocker` sends the chapter back to the queue.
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

export type Blocker =
  | "signed_out"
  | "offline"
  /** On cellular (or a metered network) and cellular downloads are off. */
  | "wifi_only"
  /** No ready reading session (still connecting, or refused). */
  | "no_session"
  | "paused";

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
  owner(): string | undefined;
  blocker(): Blocker | undefined;
  fetchPages(bookId: string, signal: AbortSignal): Promise<ReaderPage[]>;
  /** Rejects on any non-2xx answer. */
  downloadPage(url: string, uri: string, signal: AbortSignal): Promise<void>;
  /** After a 401; true when a retry may pass. */
  renewSession(url: string): Promise<boolean>;
  classifyPagesError(error: unknown): RequestOutcome;
  classifyPageError(error: unknown): RequestOutcome;
  pagesUrl(bookId: string): string;
  pageUrl(bookId: string, page: ReaderPage): string;
  /** The server's request budget. */
  concurrency(): number;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  now(): Date;
  /** The series cover is fetched then. */
  onCommitted?(record: DownloadRecord): void;
  spaceMarginBytes?: number;
}

export interface DownloadProgress {
  done: number;
  total: number;
  /** From the page list's sizes; absent until it loads or if a page has none. */
  bytes?: { done: number; total: number };
}

class JobFailure extends Error {
  constructor(readonly reason: FailReason) {
    super(`Download failed: ${reason}`);
  }
}

class JobPaused extends Error {}

class InvalidPage extends Error {}

const PAUSE = "pause";
const CANCEL = "cancel";
/** Held by the user: out of the queue until resumed. */
const HOLD = "hold";

const abortError = (signal: AbortSignal) =>
  signal.reason instanceof Error ? signal.reason : new Error("Aborted");

/** expo-file-system names the status only in the rejection's message. */
export const downloadErrorStatus = (error: unknown): number | undefined => {
  const message = error instanceof Error ? error.message : String(error);
  const match = /(?:status:?|HTTP)\s*(\d{3})/i.exec(message);
  return match ? Number(match[1]) : undefined;
};

export const classifyStatus = (status: number | undefined): RequestOutcome => {
  if (status === 401) return { kind: "renew" };
  if (status === 403) return { kind: "fail", reason: "forbidden" };
  if (status === 404 || status === 410) return { kind: "fail", reason: "gone" };
  // chapter_unreadable: asking again gets the same answer.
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

  /** For useSyncExternalStore. */
  get version() {
    return this.#version;
  }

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

  /** A stale chapter downloads its new edition; the old copy stays readable. */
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

  /** A running chapter stops and keeps its pages; a queued one is passed by. */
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

  /** Back in the queue, in its old place. */
  resume(owner: string, bookId: string) {
    this.#setJob(owner, bookId, (job) =>
      job?.state === "paused" ? { ...job, state: "queued" } : job,
    );
    this.kick();
  }

  resumeAll(owner: string) {
    for (const record of this.#deps.index.forOwner(owner)) {
      if (record.job?.state === "paused") this.resume(owner, record.bookId);
    }
  }

  retryAll(owner: string) {
    for (const record of this.#deps.index.forOwner(owner)) {
      if (record.job?.state === "failed") this.retry(owner, record.bookId);
    }
  }

  async remove(owner: string, bookId: string): Promise<void> {
    await this.#cancel(owner, bookId);
    this.#deps.files.remove(owner, bookId);
    this.#deps.index.remove(owner, bookId);
  }

  /** Puts the running chapter back in the queue; kick to start again. */
  async stop(): Promise<void> {
    const running = this.#running;
    if (!running) return;
    running.controller.abort(new Error(PAUSE));
    await running.settled;
  }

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

  /** Chapters a killed app left downloading are queued again. */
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

      // Tiles of another version (the file was replaced meanwhile) go.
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
        // Cancelled: `remove` deletes the record.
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

  /** The first page that fails for good stops the others; its reason wins. */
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

  /** Network errors and 5xx retry on the reader's budget; a 401 renews once. */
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
        // Blocked meanwhile: wait for it rather than spend the retries.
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
