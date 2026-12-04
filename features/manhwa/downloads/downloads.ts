/**
 * The app's offline chapters: one index, one engine, and what the screens call.
 * The engine is wired here to the reading session, the network state, the
 * download settings and the signed-in account.
 */
import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { File } from "expo-file-system";
import { atom } from "jotai";
import {
  MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY,
  MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES,
  MANHWA_DOWNLOADS_PURGE_STORAGE_KEY,
  MANHWA_DOWNLOADS_STORAGE_KEY,
  MANHWA_REQUEST_TIMEOUT_MS,
} from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { ProgressEntry } from "@/features/manhwa/progress/progressQueue";
import { expectedBytes } from "@/features/manhwa/reader/pages";
import { classifyPageError } from "@/features/manhwa/reader/probe";
import {
  manhwaAccessAtom,
  manhwaLimiter,
  manhwaSessionAtom,
  manhwaSourceAtom,
} from "@/features/manhwa/session/state";
import { userAtom } from "@/utils/atoms/api";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import { expoChapterFiles } from "./chapterFiles";
import {
  DownloadIndex,
  type DownloadRecord,
  ownerKey,
  persistentIndexStore,
  reconcileRecord,
} from "./downloadIndex";
import {
  type Blocker,
  classifyStatus,
  DownloadEngine,
  downloadErrorStatus,
  type RequestOutcome,
} from "./engine";

/** A page image can be a few megabytes; allow it more than a JSON request. */
const PAGE_TIMEOUT_MS = MANHWA_REQUEST_TIMEOUT_MS * 3;

// ---------------------------------------------------------------- settings

export interface DownloadSettings {
  /** Download on cellular and metered networks (off by default). */
  allowCellular: boolean;
  /** Delete a chapter once its finished read has reached the server. */
  deleteAfterReading: boolean;
  /** Pause all. */
  paused: boolean;
}

const DEFAULT_SETTINGS: DownloadSettings = {
  allowCellular: false,
  deleteAfterReading: false,
  paused: false,
};

const loadSettings = (): DownloadSettings => {
  try {
    const raw = storage.getString(MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return {
      ...DEFAULT_SETTINGS,
      ...(typeof parsed === "object" && parsed !== null ? parsed : {}),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const downloadSettingsAtom = atom<DownloadSettings>(loadSettings());

export const setDownloadSettings = (change: Partial<DownloadSettings>) => {
  const next = { ...store.get(downloadSettingsAtom), ...change };
  store.set(downloadSettingsAtom, next);
  storage.set(MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY, JSON.stringify(next));
  if (next.paused) void getDownloadEngine().stop();
  getDownloadEngine().kick();
};

// ----------------------------------------------------------------- account

/**
 * The signed-in account's key: the server's ID and the user's. Undefined
 * while signed out, or for a user record without a server ID (then nothing
 * is downloaded, rather than risk a key that changes later and looks like
 * another account).
 */
export const ownerOf = (
  user: { Id?: string | null; ServerId?: string | null } | null | undefined,
): string | undefined =>
  user?.Id && user.ServerId ? ownerKey(user.ServerId, user.Id) : undefined;

export const downloadOwnerAtom = atom((get) => ownerOf(get(userAtom)));

export const currentOwner = () => store.get(downloadOwnerAtom);

// ----------------------------------------------------------------- network

let network: NetInfoState | null = null;

/** Kept by `useDownloadsLifecycle` from NetInfo. */
export const setNetworkState = (state: NetInfoState) => {
  network = state;
};

/** Cellular, or a network the system calls expensive (Low Data Mode). */
export const isMeteredNetwork = (state: NetInfoState | null): boolean => {
  if (!state) return false;
  const details = state.details as { isConnectionExpensive?: boolean } | null;
  return state.type === "cellular" || details?.isConnectionExpensive === true;
};

export const downloadBlocker = (): Blocker | undefined => {
  const settings = store.get(downloadSettingsAtom);
  if (settings.paused) return "paused";
  if (!network || network.isConnected === false) return "offline";
  if (isMeteredNetwork(network) && !settings.allowCellular) return "wifi_only";
  const session = store.get(manhwaSessionAtom);
  if (
    !session ||
    !store.get(manhwaSourceAtom) ||
    store.get(manhwaAccessAtom).access.state !== "ready"
  ) {
    return "no_session";
  }
  return undefined;
};

// ------------------------------------------------------------------ engine

export const downloadIndex = new DownloadIndex(
  persistentIndexStore(storage, MANHWA_DOWNLOADS_STORAGE_KEY),
);

const abortableSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener?.("abort", done);
      resolve();
    }
    signal.addEventListener?.("abort", done);
  });

/** The session and source a request runs on, read when it runs. */
const reading = () => {
  const session = store.get(manhwaSessionAtom);
  const source = store.get(manhwaSourceAtom);
  if (!session || !source) throw new Error("No reading session");
  return { session, source };
};

const pagesOutcome = (error: unknown): RequestOutcome => {
  const failure = classifyPageError(error);
  switch (failure.kind) {
    case "chapter_changed":
      return { kind: "fail", reason: "gone" };
    case "no_access":
      return { kind: "fail", reason: "forbidden" };
    case "unreadable":
      return { kind: "fail", reason: "failed" };
    // No session: the blocker says so and the chapter waits for one.
    case "session":
      return { kind: "retry" };
    default:
      return { kind: "retry", retryAfterMs: failure.retryAfterMs };
  }
};

/** Fetches the series cover once, for the offline library. Best effort. */
const saveCover = (record: DownloadRecord) => {
  const session = store.get(manhwaSessionAtom);
  const url = record.coverUrl;
  if (
    !session ||
    !url ||
    expoChapterFiles.hasCover(record.owner, record.seriesId)
  ) {
    return;
  }
  const headers = session.imageHeaders(url);
  if (!headers) return;
  void manhwaLimiter
    .run(
      () =>
        File.downloadFileAsync(
          url,
          new File(expoChapterFiles.coverUri(record.owner, record.seriesId)),
          { headers, idempotent: true },
        ),
      { priority: "low" },
    )
    .catch(() => undefined);
};

let engine: DownloadEngine | null = null;

export const getDownloadEngine = (): DownloadEngine => {
  engine ??= new DownloadEngine({
    index: downloadIndex,
    files: expoChapterFiles,
    owner: currentOwner,
    blocker: downloadBlocker,
    fetchPages: (bookId, signal) => {
      const { session, source } = reading();
      return source.fetchPages(session, bookId, signal);
    },
    downloadPage: (url, uri, signal) =>
      manhwaLimiter.run(
        async () => {
          const headers = store.get(manhwaSessionAtom)?.imageHeaders(url);
          if (!headers) throw new Error("No reading session");
          const controller = new AbortController();
          const forward = () => controller.abort();
          const timeout = setTimeout(forward, PAGE_TIMEOUT_MS);
          if (signal.aborted) forward();
          signal.addEventListener?.("abort", forward);
          try {
            await File.downloadFileAsync(url, new File(uri), {
              headers,
              idempotent: true,
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timeout);
            signal.removeEventListener?.("abort", forward);
          }
        },
        { priority: "low", signal },
      ),
    renewSession: async (url) => {
      const session = store.get(manhwaSessionAtom);
      const source = store.get(manhwaSourceAtom);
      if (!session || !source) return false;
      const failure = await source.probe(session, url);
      return failure.kind !== "session";
    },
    classifyPagesError: pagesOutcome,
    classifyPageError: (error) => classifyStatus(downloadErrorStatus(error)),
    pagesUrl: (bookId) => store.get(manhwaSourceAtom)?.pagesUrl(bookId) ?? "",
    pageUrl: (bookId, page) =>
      store.get(manhwaSourceAtom)?.pageUrl(bookId, page) ?? "",
    concurrency: () => manhwaLimiter.limit,
    sleep: abortableSleep,
    now: () => new Date(),
    onCommitted: saveCover,
  });
  return engine;
};

// ------------------------------------------------------------ for screens

export interface SeriesRef {
  id: string;
  title: string;
  coverUrl?: string;
}

const recordFields = (
  series: SeriesRef,
  chapter: Chapter,
): Omit<DownloadRecord, "owner"> => ({
  bookId: chapter.id,
  seriesId: series.id,
  seriesTitle: series.title,
  ...(series.coverUrl ? { coverUrl: series.coverUrl } : {}),
  number: chapter.number,
  numberSort: chapter.numberSort,
  pagesCount: chapter.pagesCount,
  ...(chapter.version ? { version: chapter.version } : {}),
  ...(chapter.progress ? { serverProgress: chapter.progress } : {}),
});

/** Queues chapters for the signed-in account; how many were new. */
export const enqueueChapters = (
  series: SeriesRef,
  chapters: readonly Chapter[],
): number => {
  const owner = currentOwner();
  if (!owner) return 0;
  return getDownloadEngine().enqueue(
    owner,
    chapters.map((chapter) => recordFields(series, chapter)),
  );
};

export const retryDownload = (bookId: string) => {
  const owner = currentOwner();
  if (owner) getDownloadEngine().retry(owner, bookId);
};

/** Holds one chapter (Downloads); the queue passes it by. */
export const pauseDownload = async (bookId: string) => {
  const owner = currentOwner();
  if (owner) await getDownloadEngine().pause(owner, bookId);
};

export const resumeDownload = (bookId: string) => {
  const owner = currentOwner();
  if (owner) getDownloadEngine().resume(owner, bookId);
};

export const resumeAllDownloads = () => {
  const owner = currentOwner();
  if (owner) getDownloadEngine().resumeAll(owner);
};

export const retryAllDownloads = () => {
  const owner = currentOwner();
  if (owner) getDownloadEngine().retryAll(owner);
};

/** Deletes a chapter, and its series' saved cover with its last chapter. */
const removeChapter = async (owner: string, bookId: string) => {
  const seriesId = downloadIndex.get(owner, bookId)?.seriesId;
  await getDownloadEngine().remove(owner, bookId);
  if (
    seriesId &&
    !downloadIndex
      .forOwner(owner)
      .some((record) => record.seriesId === seriesId)
  ) {
    expoChapterFiles.removeCover(owner, seriesId);
  }
};

export const removeDownload = async (bookId: string) => {
  const owner = currentOwner();
  if (owner) await removeChapter(owner, bookId);
};

export const removeDownloads = async (
  pick: (record: DownloadRecord) => boolean,
) => {
  const owner = currentOwner();
  if (!owner) return;
  for (const record of downloadIndex.forOwner(owner).filter(pick)) {
    await removeChapter(owner, record.bookId);
  }
};

/**
 * Whether the account has finished a chapter, as far as this device knows:
 * the server said so, or a finished read waits in the progress queue.
 */
export const isChapterRead = (
  record: DownloadRecord,
  queued: Pick<ProgressEntry, "position" | "pagesCount"> | undefined,
): boolean =>
  queued
    ? queued.position >= queued.pagesCount
    : record.serverProgress?.completed === true;

/**
 * What the server's chapter list says about this account's downloads of a
 * series: new numbers, progress, and editions that changed. A changed
 * edition downloads again by itself on Wi-Fi; the old copy stays readable
 * until the new one is complete.
 */
export const reconcileSeries = (
  seriesId: string,
  chapters: readonly Chapter[],
  seriesTitle?: string,
) => {
  const owner = currentOwner();
  if (!owner) return;
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const refresh: Chapter[] = [];
  for (const record of downloadIndex.forOwner(owner)) {
    if (record.seriesId !== seriesId) continue;
    const chapter = byId.get(record.bookId);
    if (!chapter) continue;
    const next = reconcileRecord(record, chapter, seriesTitle);
    if (!next) continue;
    downloadIndex.update(owner, record.bookId, () => next);
    if (next.stale && !record.stale) {
      writeInfoLog("Manhwa download has a new edition on the server");
      refresh.push(chapter);
    }
  }
  if (refresh.length > 0 && !isMeteredNetwork(network)) {
    const sample = downloadIndex.get(owner, refresh[0].id);
    enqueueChapters(
      {
        id: seriesId,
        title: sample?.seriesTitle ?? seriesTitle ?? "",
        coverUrl: sample?.coverUrl,
      },
      refresh,
    );
  }
};

/**
 * A finished read reached the server: remember it for offline display, and
 * delete the chapter when the user asked for that. A 409 counts as reached:
 * the server already holds a newer read.
 */
export const onReadSettled = (
  entry: ProgressEntry,
  outcome: "saved" | "conflict" | "rejected" | "gone" | "forbidden",
) => {
  const owner = currentOwner();
  if (!owner || (outcome !== "saved" && outcome !== "conflict")) return;
  const record = downloadIndex.get(owner, entry.bookId);
  if (!record) return;
  const finished = entry.position >= entry.pagesCount;
  if (outcome === "saved") {
    downloadIndex.update(owner, entry.bookId, (current) =>
      current
        ? {
            ...current,
            serverProgress: {
              page: entry.position,
              completed: finished,
              readDate: entry.modified,
            },
          }
        : current,
    );
  }
  if (finished && store.get(downloadSettingsAtom).deleteAfterReading) {
    void removeChapter(owner, entry.bookId);
  }
};

/**
 * Once after the storage migration that dropped the bridge's downloads from
 * the index: their files go too. Tried again at each sign-in until the store
 * is gone.
 */
const purgeDroppedDownloads = () => {
  if (!storage.getBoolean(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY)) return;
  if (expoChapterFiles.removeAll()) {
    storage.remove(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY);
    writeInfoLog("Manhwa downloads: deleted the bridge's chapter files");
  }
};

/**
 * Another account signed in: the previous account's chapters are deleted,
 * so no other account can ever read them.
 */
export const purgeOtherAccounts = (owner: string) => {
  purgeDroppedDownloads();
  const others = downloadIndex.othersThan(owner);
  for (const record of others) {
    expoChapterFiles.remove(record.owner, record.bookId);
    downloadIndex.remove(record.owner, record.bookId);
  }
  try {
    expoChapterFiles.removeOwnersExcept(owner);
  } catch {
    // The next sign-in sweeps again.
  }
  if (others.length > 0) {
    writeInfoLog(
      `Removed ${others.length} offline chapters of another account`,
    );
  }
};

/** Free space after the margin, for "Not enough space". */
export const hasSpaceFor = (bytes: number): boolean =>
  expoChapterFiles.freeBytes() >= bytes + MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES;

/**
 * The size of chapters before they are queued, summed from their image
 * lists (from the tiles' pixels). Chapters whose list did not load
 * count in `unknown`.
 */
export const estimateChapters = async (
  chapters: readonly Chapter[],
): Promise<{ bytes: number; unknown: number }> => {
  let bytes = 0;
  let unknown = 0;
  await Promise.all(
    chapters.map(async (chapter) => {
      try {
        const { session, source } = reading();
        const pages = await source.fetchPages(session, chapter.id);
        bytes += pages.reduce((sum, page) => sum + expectedBytes(page), 0);
      } catch {
        unknown += 1;
      }
    }),
  );
  return { bytes, unknown };
};

/**
 * A series as the offline screens show it, from its downloaded chapters:
 * the title and cover saved with them, counts of what is on this device.
 */
export const offlineSeries = (
  records: readonly DownloadRecord[],
  seriesId: string,
): LibrarySeries | undefined => {
  const own = records.filter(
    (record) => record.seriesId === seriesId && record.copy,
  );
  if (own.length === 0) return undefined;
  const owner = own[0].owner;
  return {
    id: seriesId,
    title: own[0].seriesTitle,
    coverUrl: expoChapterFiles.savedCoverUri(owner, seriesId),
    author: "",
    status: "",
    genres: [],
    description: "",
    chapters: own.length,
    read: own.filter((record) => record.serverProgress?.completed).length,
    newChapters: [],
    resume: null,
    progressUnavailable: false,
  };
};

/** The saved cover of a series, for the offline library. */
export const savedCoverUri = (seriesId: string): string | undefined => {
  const owner = currentOwner();
  return owner ? expoChapterFiles.savedCoverUri(owner, seriesId) : undefined;
};

/** First NetInfo read, so the blocker is right before the first event. */
export const refreshNetworkState = async () => {
  setNetworkState(await NetInfo.fetch());
};
