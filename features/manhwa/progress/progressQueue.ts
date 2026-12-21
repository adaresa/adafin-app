// Reading progress waiting for the server. One entry per book and account,
// only the newest read kept; sent oldest first, one at a time, with the read's
// own time, so a stale read never overwrites a newer one (it counts as a 409).
// A temporary failure keeps the entry and stops the pass.

export interface ProgressEntry {
  serverKey: string;
  userId: string;
  bookId: string;
  seriesId: string;
  /** 1-based page; equal to `pagesCount` marks the chapter read. */
  position: number;
  pagesCount: number;
  /** When the page was read: device time, ISO 8601 with milliseconds. */
  modified: string;
}

export interface ProgressStore {
  load(): ProgressEntry[];
  save(entries: readonly ProgressEntry[]): void;
}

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

/** Unreadable entries are skipped rather than failing the whole queue. */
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

export type ProgressSendResult =
  /** After any session renewal. */
  | { kind: "status"; status: number }
  /** 502, 503, 504 or no network. */
  | { kind: "unavailable"; retryAfterMs?: number }
  | { kind: "no_session" };

/**
 * 409 `conflict`, 400 `rejected`, 404 `gone`, 403 `forbidden`; `keep` retries.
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

  /** False when the queue already holds this read or a newer one. */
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

  latest(scope: ProgressScope, bookId: string): ProgressEntry | undefined {
    const key = keyOf({ ...scope, bookId });
    return this.#store.load().find((entry) => keyOf(entry) === key);
  }

  /** Drops a read not sent yet. */
  drop(scope: ProgressScope, bookId: string): void {
    const key = keyOf({ ...scope, bookId });
    const entries = this.#store.load();
    const kept = entries.filter((entry) => keyOf(entry) !== key);
    if (kept.length < entries.length) this.#store.save(kept);
  }

  /** Oldest first. */
  pending(): ProgressEntry[] {
    return this.#store
      .load()
      .sort((a, b) => time(a.modified) - time(b.modified));
  }

  /**
   * Sends one account's reads, oldest first. A call during a pass joins it and
   * makes it go round once more; other accounts' entries stay.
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

  /** Unless a newer read of the book replaced the entry meanwhile. */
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
