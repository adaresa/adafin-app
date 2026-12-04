/**
 * The index of offline chapters: which chapters each account has downloaded
 * or queued, kept in MMKV beside the files.
 *
 * - Every record belongs to one account, its `owner`: the Jellyfin server's
 *   ID and the user's ID. The server's ID, not its URL, so switching between
 *   a home and a remote address of the same server never looks like another
 *   account.
 * - Only the signed-in account's records are ever shown or read. Signed out,
 *   nothing is; the same account signing in again sees its chapters again;
 *   another account signing in deletes them (`useDownloadsLifecycle`).
 * - A record holds the job (queued, downloading, failed) and the committed
 *   copy on disk, either or both: a chapter whose server edition changed keeps
 *   its old copy readable while the new one downloads.
 *
 * Live page counts of the running download are not written here on every
 * page; the engine keeps them in memory.
 */
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";

export type FailReason =
  /** 403: the reading service refuses this title. */
  | "forbidden"
  /** 404: the chapter was removed or re-analysed. */
  | "gone"
  /** Not enough free space for the chapter plus the margin. */
  | "no_space"
  /** The server stayed unavailable through every retry. */
  | "unavailable"
  /** A page arrived that is not an image, again and again. */
  | "invalid"
  | "failed";

export interface DownloadJob {
  /**
   * `paused`: the user held this one chapter (Downloads); the queue passes it
   * by until it is resumed. Pause all is a blocker instead.
   */
  state: "queued" | "downloading" | "failed" | "paused";
  reason?: FailReason;
  /** When it was queued; the queue runs oldest first. */
  queuedAt: string;
  /**
   * The chapter version the partial folder's tiles belong to. Tiles of
   * another version are discarded, never mixed into this one.
   */
  version?: string;
}

/** The chapter as committed to disk. */
export interface ChapterCopy {
  pagesCount: number;
  /** The chapter version of the tiles on disk, to spot a new edition. */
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
  /** The series cover on the server, saved beside the chapters once. */
  coverUrl?: string;
  number: string;
  numberSort: number;
  /** The server's page count and version when last seen. */
  pagesCount: number;
  version?: string;
  job?: DownloadJob;
  copy?: ChapterCopy;
  /** The copy is an older edition than the server's. */
  stale?: boolean;
  /**
   * The server's reading progress as last seen online, so the chapter list
   * and the reader know where the account was while offline.
   */
  serverProgress?: ServerProgress;
}

/** The account downloads belong to. */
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

  /** Bumped by every change, for useSyncExternalStore. */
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

  /** One account's records; nothing for no account. */
  forOwner(owner: string | undefined): DownloadRecord[] {
    if (!owner) return [];
    return [...this.#records.values()].filter(
      (record) => record.owner === owner,
    );
  }

  /** Records of every account except `owner`. */
  othersThan(owner: string): DownloadRecord[] {
    return [...this.#records.values()].filter(
      (record) => record.owner !== owner,
    );
  }

  /**
   * Changes one record. `change` gets the current record (or undefined) and
   * returns the new one, or undefined to remove it. A record with neither a
   * job nor a copy is removed: there is nothing left to show.
   */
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

/** What a chapter row shows for its download. */
export type DownloadStatus =
  | "none"
  | "queued"
  | "downloading"
  | "failed"
  | "complete"
  /** Downloaded, but the server has a newer edition. */
  | "stale";

export const downloadStatus = (
  record: DownloadRecord | undefined,
): DownloadStatus => {
  if (!record) return "none";
  if (record.job?.state === "downloading") return "downloading";
  // A held chapter waits like a queued one wherever a chapter row shows it;
  // the Downloads queue tells the two apart.
  if (record.job?.state === "queued" || record.job?.state === "paused") {
    return "queued";
  }
  if (record.job?.state === "failed") return record.copy ? "stale" : "failed";
  if (record.copy) return record.stale ? "stale" : "complete";
  return "none";
};

/** The copy on disk is an older edition than the server's chapter. */
const isStale = (copy: ChapterCopy | undefined, chapter: Chapter) =>
  Boolean(copy?.version && chapter.version && copy.version !== chapter.version);

/**
 * What the server's chapter list says about a downloaded chapter: its
 * current number, page count and version, its reading progress, and
 * whether the copy on disk is an older edition. Undefined when nothing
 * changes. A list without page counts keeps the count already known.
 */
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

/** A series' downloaded chapters as the chapter list shows them offline. */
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
  /** Chapters with a copy on disk. */
  downloaded: number;
  /** Chapters queued, downloading or failed. */
  pending: number;
  sizeBytes: number;
}

/** Downloads grouped by series, by title. */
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
