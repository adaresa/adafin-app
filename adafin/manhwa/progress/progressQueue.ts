/**
 * Reading progress waiting to reach the server (app-v1-spec §2.7, §3.4).
 *
 * - One entry per book and account: a newer read of the same book replaces
 *   the queued one, an older one is ignored, so only the latest read of each
 *   book is ever sent.
 * - Flushing sends the oldest read first, one at a time, as
 *   `PUT <komga>/books/{id}/progression` with the read's own time as
 *   `modified`. The server keeps a write only when that time is after its
 *   stored read, so a stale read can never overwrite a newer one: it answers
 *   409 and the entry is dropped.
 * - A temporary failure keeps the entry and stops the pass; the caller decides
 *   when to try again.
 *
 * The queue sits on a `ProgressStore`: on disk in the app
 * (`persistentProgressStore`, MMKV), in memory in tests.
 */

export interface ProgressEntry {
  /** `serverKey()` of the Jellyfin server. */
  serverKey: string;
  userId: string;
  bookId: string;
  /** For refreshing the series once the server has answered. */
  seriesId: string;
  /** 1-based page; equal to `pagesCount` marks the chapter read. */
  position: number;
  pagesCount: number;
  /** When the page was read, the device's time in ISO 8601 with milliseconds. */
  modified: string;
  /** The page's file name and media type, for the progression locator. */
  href: string;
  mediaType: string;
}

export interface ProgressStore {
  load(): ProgressEntry[];
  save(entries: readonly ProgressEntry[]): void;
}

/** The part of MMKV a store on disk needs, so tests can stand in for it. */
export interface KeyValueStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const isEntry = (value: unknown): value is ProgressEntry => {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.serverKey === "string" &&
    typeof entry.userId === "string" &&
    typeof entry.bookId === "string" &&
    typeof entry.position === "number" &&
    typeof entry.modified === "string"
  );
};

/**
 * The queue on disk (M4): reads made offline survive the app being killed
 * and are sent on the next launch that has a session. Unreadable entries are
 * skipped rather than failing the whole queue.
 */
export const persistentProgressStore = (
  storage: KeyValueStorage,
  key: string,
): ProgressStore => ({
  load: () => {
    try {
      const raw = storage.getString(key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      return [];
    }
  },
  save: (entries) => {
    if (entries.length === 0) storage.remove(key);
    else storage.set(key, JSON.stringify(entries));
  },
});

/** M3's store: the queue lives as long as the app process. */
export const memoryProgressStore = (
  initial: ProgressEntry[] = [],
): ProgressStore => {
  let entries = [...initial];
  return {
    load: () => [...entries],
    save: (next) => {
      entries = [...next];
    },
  };
};

/** What sending one entry came to, before the queue reads it. */
export type ProgressSendResult =
  /** The server answered with this status (after any session renewal). */
  | { kind: "status"; status: number }
  /** 502, 503, 504 or no network: try again later. */
  | { kind: "unavailable"; retryAfterMs?: number }
  /** No usable session right now (signed out, refused, re-exchange failed). */
  | { kind: "no_session" };

/**
 * - `saved`: accepted.
 * - `conflict`: 409, a newer read exists elsewhere.
 * - `rejected`: 400, the position does not fit the book (a swapped edition).
 * - `gone`: 404, the book is no longer on the server.
 * - `forbidden`: 403, no access to this title any more.
 * - `keep`: worth sending again later.
 */
export type ProgressOutcome =
  | "saved"
  | "conflict"
  | "rejected"
  | "gone"
  | "forbidden"
  | "keep";

export const classifyProgressResult = (
  result: ProgressSendResult,
): ProgressOutcome => {
  if (result.kind !== "status") return "keep";
  const { status } = result;
  if (status >= 200 && status < 300) return "saved";
  if (status === 409) return "conflict";
  if (status === 400) return "rejected";
  if (status === 404 || status === 410) return "gone";
  if (status === 403) return "forbidden";
  // 401 means the session could not be renewed; 408, 429 and 5xx pass.
  if (status === 401 || status === 408 || status === 429 || status >= 500) {
    return "keep";
  }
  // Any other answer is definite, and sending it again would get it again.
  return "rejected";
};

export interface ProgressScope {
  serverKey: string;
  userId: string;
}

export interface FlushResult {
  /** Entries the server answered for (and that left the queue). */
  settled: number;
  /** Set when the pass stopped on an entry worth sending again later. */
  blocked?: { retryAfterMs?: number };
}

export type SendProgress = (
  entry: ProgressEntry,
) => Promise<ProgressSendResult>;

export type OnProgressSettled = (
  entry: ProgressEntry,
  outcome: Exclude<ProgressOutcome, "keep">,
) => void;

const time = (iso: string): number => {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const keyOf = (entry: Pick<ProgressEntry, "serverKey" | "userId" | "bookId">) =>
  `${entry.serverKey}|${entry.userId}|${entry.bookId}`;

const inScope = (entry: ProgressEntry, scope: ProgressScope) =>
  entry.serverKey === scope.serverKey && entry.userId === scope.userId;

export class ProgressQueue {
  readonly #store: ProgressStore;
  #flushing: Promise<FlushResult> | null = null;
  #again = false;

  constructor(store: ProgressStore) {
    this.#store = store;
  }

  /**
   * Queues a read. Returns false when the queue already holds this read or a
   * newer one of the same book, and leaves it unchanged.
   */
  enqueue(entry: ProgressEntry): boolean {
    const entries = this.#store.load();
    const key = keyOf(entry);
    const index = entries.findIndex((queued) => keyOf(queued) === key);
    if (index >= 0) {
      if (time(entries[index].modified) >= time(entry.modified)) return false;
      entries[index] = entry;
    } else {
      entries.push(entry);
    }
    this.#store.save(entries);
    return true;
  }

  /** The queued read of a book, if any. */
  latest(scope: ProgressScope, bookId: string): ProgressEntry | undefined {
    const key = keyOf({ ...scope, bookId });
    return this.#store.load().find((entry) => keyOf(entry) === key);
  }

  /** Every queued read, oldest first. */
  pending(): ProgressEntry[] {
    return this.#store
      .load()
      .sort((a, b) => time(a.modified) - time(b.modified));
  }

  /**
   * Sends the queued reads of one account, oldest first. A call while a pass
   * runs joins it, and the pass goes round once more for anything queued in
   * the meantime. Entries of other accounts stay for when they sign in.
   */
  flush(
    scope: ProgressScope,
    send: SendProgress,
    onSettled?: OnProgressSettled,
  ): Promise<FlushResult> {
    if (this.#flushing) {
      this.#again = true;
      return this.#flushing;
    }
    this.#flushing = this.#runFlush(scope, send, onSettled).finally(() => {
      this.#flushing = null;
    });
    return this.#flushing;
  }

  async #runFlush(
    scope: ProgressScope,
    send: SendProgress,
    onSettled?: OnProgressSettled,
  ): Promise<FlushResult> {
    let settled = 0;
    do {
      this.#again = false;
      for (;;) {
        const entry = this.pending().find((queued) => inScope(queued, scope));
        if (!entry) break;
        let result: ProgressSendResult;
        try {
          result = await send(entry);
        } catch {
          result = { kind: "unavailable" };
        }
        const outcome = classifyProgressResult(result);
        if (outcome === "keep") {
          return {
            settled,
            blocked: {
              retryAfterMs:
                result.kind === "unavailable" ? result.retryAfterMs : undefined,
            },
          };
        }
        this.#remove(entry);
        settled += 1;
        onSettled?.(entry, outcome);
      }
    } while (this.#again);
    return { settled };
  }

  /** Removes the entry unless a newer read of the book replaced it meanwhile. */
  #remove(sent: ProgressEntry) {
    const entries = this.#store.load();
    const index = entries.findIndex(
      (queued) =>
        keyOf(queued) === keyOf(sent) && queued.modified === sent.modified,
    );
    if (index < 0) return;
    entries.splice(index, 1);
    this.#store.save(entries);
  }
}

/** The body of `PUT /books/{id}/progression` (app-v1-spec §3.4). */
export const progressionBody = (
  entry: ProgressEntry,
  device: { id: string; name: string },
) => ({
  modified: entry.modified,
  device,
  locator: {
    href: entry.href,
    type: entry.mediaType,
    locations: { position: entry.position },
  },
});

export const progressionUrl = (komgaUrl: string, bookId: string): string =>
  `${komgaUrl}/books/${encodeURIComponent(bookId)}/progression`;
