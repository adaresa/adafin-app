/**
 * The offline chapters index, in MMKV. Each record's `owner` is the server's
 * ID (not its URL, so a home and a remote address are one account) and the
 * user's ID; only the signed-in account's records are ever shown or read.
 * A record holds a job, a committed copy, or both while a new edition downloads.
 */
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";

export type FailReason =
  | "forbidden"
  | "gone"
  | "no_space"
  | "unavailable"
  /** A page arrived that is not an image, again and again. */
  | "invalid"
  | "failed";

export interface DownloadJob {
  /** `paused` holds one chapter; Pause all is a blocker instead. */
  state: "queued" | "downloading" | "failed" | "paused";
  reason?: FailReason;
  queuedAt: string;
  /** The version the partial folder's tiles belong to. */
  version?: string;
}

export interface ChapterCopy {
  pagesCount: number;
  version?: string;
  sizeBytes: number;
  downloadedAt: string;
}

export interface ServerProgress {
  page: number;
  completed: boolean;
  readDate?: string;
}

export interface DownloadRecord {
  owner: string;
  bookId: string;
  seriesId: string;
  seriesTitle: string;
  /** Saved beside the chapters once. */
  coverUrl?: string;
  number: string;
  numberSort: number;
  /** The server's page count and version when last seen. */
  pagesCount: number;
  version?: string;
  job?: DownloadJob;
  copy?: ChapterCopy;
  stale?: boolean;
  /** As last seen online, for the chapter list and the reader offline. */
  serverProgress?: ServerProgress;
}

export const ownerKey = (serverId: string, userId: string): string =>
  `${serverId}|${userId}`;

const recordKey = (owner: string, bookId: string) => `${owner}|${bookId}`;

const isRecord = (value: unknown): value is DownloadRecord => {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.owner === "string" &&
    typeof record.bookId === "string" &&
    typeof record.seriesId === "string"
  );
};

export interface IndexStore {
  load(): DownloadRecord[];
  save(records: readonly DownloadRecord[]): void;
}

export const persistentIndexStore = (
  storage: KeyValueStorage,
  key: string,
): IndexStore => ({
  load: () => {
    try {
      const raw = storage.getString(key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
    } catch {
      return [];
    }
  },
  save: (records) => {
    if (records.length === 0) storage.remove(key);
    else storage.set(key, JSON.stringify(records));
  },
});

export const memoryIndexStore = (
  initial: DownloadRecord[] = [],
): IndexStore => {
  let records = [...initial];
  return {
    load: () => records.map((record) => ({ ...record })),
    save: (next) => {
      records = next.map((record) => ({ ...record }));
    },
  };
};

export class DownloadIndex {
  readonly #store: IndexStore;
  readonly #records = new Map<string, DownloadRecord>();
  readonly #listeners = new Set<() => void>();
  #version = 0;

  constructor(store: IndexStore) {
    this.#store = store;
    for (const record of store.load()) {
      this.#records.set(recordKey(record.owner, record.bookId), record);
    }
  }

  /** For useSyncExternalStore. */
  get version() {
    return this.#version;
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  get(owner: string, bookId: string): DownloadRecord | undefined {
    return this.#records.get(recordKey(owner, bookId));
  }

  /** Every account's records; for housekeeping only, never for display. */
  all(): DownloadRecord[] {
    return [...this.#records.values()];
  }

  forOwner(owner: string | undefined): DownloadRecord[] {
    if (!owner) return [];
    return [...this.#records.values()].filter(
      (record) => record.owner === owner,
    );
  }

  othersThan(owner: string): DownloadRecord[] {
    return [...this.#records.values()].filter(
      (record) => record.owner !== owner,
    );
  }

  /** A record with no job and no copy is removed. */
  update(
    owner: string,
    bookId: string,
    change: (current: DownloadRecord | undefined) => DownloadRecord | undefined,
  ): DownloadRecord | undefined {
    const key = recordKey(owner, bookId);
    const before = this.#records.get(key);
    const after = change(before);
    if (after === before) return before;
    if (!after || (!after.job && !after.copy)) {
      if (!before) return undefined;
      this.#records.delete(key);
    } else {
      this.#records.set(key, after);
    }
    this.#commit();
    return after && (after.job || after.copy) ? after : undefined;
  }

  remove(owner: string, bookId: string) {
    this.update(owner, bookId, () => undefined);
  }

  #commit() {
    this.#version += 1;
    this.#store.save([...this.#records.values()]);
    for (const listener of this.#listeners) listener();
  }
}

export type DownloadStatus =
  | "none"
  | "queued"
  | "downloading"
  | "failed"
  | "complete"
  | "stale";

export const downloadStatus = (
  record: DownloadRecord | undefined,
): DownloadStatus => {
  if (!record) return "none";
  if (record.job?.state === "downloading") return "downloading";
  // Only the Downloads queue tells a held chapter from a queued one.
  if (record.job?.state === "queued" || record.job?.state === "paused") {
    return "queued";
  }
  if (record.job?.state === "failed") return record.copy ? "stale" : "failed";
  if (record.copy) return record.stale ? "stale" : "complete";
  return "none";
};

const isStale = (copy: ChapterCopy | undefined, chapter: Chapter) =>
  Boolean(copy?.version && chapter.version && copy.version !== chapter.version);

/** Undefined when nothing changes; a list without counts keeps the known one. */
export const reconcileRecord = (
  record: DownloadRecord,
  chapter: Chapter,
  seriesTitle?: string,
): DownloadRecord | undefined => {
  const stale = isStale(record.copy, chapter);
  const next: DownloadRecord = {
    ...record,
    number: chapter.number,
    numberSort: chapter.numberSort,
    pagesCount: chapter.pagesCount || record.pagesCount,
    ...(chapter.version ? { version: chapter.version } : {}),
    ...(seriesTitle ? { seriesTitle } : {}),
    stale,
    serverProgress: chapter.progress,
  };
  if (!next.serverProgress) delete next.serverProgress;
  return JSON.stringify(next) === JSON.stringify(record) ? undefined : next;
};

export const offlineChapters = (
  records: readonly DownloadRecord[],
  seriesId: string,
): Chapter[] =>
  records
    .filter((record) => record.seriesId === seriesId && record.copy)
    .sort((a, b) => a.numberSort - b.numberSort)
    .map((record) => ({
      id: record.bookId,
      number: record.number,
      numberSort: record.numberSort,
      pagesCount: record.copy?.pagesCount ?? record.pagesCount,
      ...(record.copy?.version ? { version: record.copy.version } : {}),
      ...(record.serverProgress ? { progress: record.serverProgress } : {}),
    }));

export interface SeriesDownloads {
  seriesId: string;
  title: string;
  downloaded: number;
  /** Queued, downloading or failed. */
  pending: number;
  sizeBytes: number;
}

export const seriesDownloads = (
  records: readonly DownloadRecord[],
): SeriesDownloads[] => {
  const bySeries = new Map<string, SeriesDownloads>();
  for (const record of records) {
    const entry = bySeries.get(record.seriesId) ?? {
      seriesId: record.seriesId,
      title: record.seriesTitle,
      downloaded: 0,
      pending: 0,
      sizeBytes: 0,
    };
    if (record.copy) {
      entry.downloaded += 1;
      entry.sizeBytes += record.copy.sizeBytes;
    }
    if (record.job) entry.pending += 1;
    if (!entry.title) entry.title = record.seriesTitle;
    bySeries.set(record.seriesId, entry);
  }
  return [...bySeries.values()].sort((a, b) => a.title.localeCompare(b.title));
};
