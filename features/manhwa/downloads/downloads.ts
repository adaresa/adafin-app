/** The offline chapters' index and engine, and what the screens call. */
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

export interface DownloadSettings {
  /** Cellular and metered networks. */
  allowCellular: boolean;
  /** Once its finished read has reached the server. */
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

/** None without a server ID: a key that changes later is another account. */
export const ownerOf = (
  user: { Id?: string | null; ServerId?: string | null } | null | undefined,
): string | undefined =>
  user?.Id && user.ServerId ? ownerKey(user.ServerId, user.Id) : undefined;

export const downloadOwnerAtom = atom((get) => ownerOf(get(userAtom)));

export const currentOwner = () => store.get(downloadOwnerAtom);

let network: NetInfoState | null = null;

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

/** Read when the request runs. */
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

/** For the offline library; best effort. */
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

const withOwner = <T>(act: (owner: string) => T): T | undefined => {
  const owner = currentOwner();
  return owner ? act(owner) : undefined;
};

/** How many were new. */
export const enqueueChapters = (
  series: SeriesRef,
  chapters: readonly Chapter[],
): number =>
  withOwner((owner) =>
    getDownloadEngine().enqueue(
      owner,
      chapters.map((chapter) => recordFields(series, chapter)),
    ),
  ) ?? 0;

export const retryDownload = (bookId: string) =>
  withOwner((owner) => getDownloadEngine().retry(owner, bookId));

export const pauseDownload = async (bookId: string) => {
  await withOwner((owner) => getDownloadEngine().pause(owner, bookId));
};

export const resumeDownload = (bookId: string) =>
  withOwner((owner) => getDownloadEngine().resume(owner, bookId));

export const resumeAllDownloads = () =>
  withOwner((owner) => getDownloadEngine().resumeAll(owner));

export const retryAllDownloads = () =>
  withOwner((owner) => getDownloadEngine().retryAll(owner));

/** The series' saved cover goes with its last chapter. */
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

const beingRead = new Set<string>();
/** Read chapters to delete once the reader leaves them, with their owner. */
const deleteOnLeave = new Map<string, string>();

/**
 * While the reader shows a chapter its files stay: deleting them on the read
 * would reload it from the server at its first page, under the reader.
 */
export const keepWhileReading = (bookId: string) => {
  beingRead.add(bookId);
  return () => {
    beingRead.delete(bookId);
    const owner = deleteOnLeave.get(bookId);
    deleteOnLeave.delete(bookId);
    if (owner) void removeChapter(owner, bookId);
  };
};

/** Delete after reading, and smart downloads. */
export const removeReadDownload = async (bookId: string) => {
  await withOwner(async (owner) => {
    if (beingRead.has(bookId)) deleteOnLeave.set(bookId, owner);
    else await removeChapter(owner, bookId);
  });
};

export const removeDownload = async (bookId: string) => {
  await withOwner((owner) => removeChapter(owner, bookId));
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

/** The server said so, or a finished read waits in the progress queue. */
export const isChapterRead = (
  record: DownloadRecord,
  queued: Pick<ProgressEntry, "position" | "pagesCount"> | undefined,
): boolean =>
  record.serverProgress?.completed === true ||
  (queued !== undefined && queued.position >= queued.pagesCount);

/** A changed edition downloads again on Wi-Fi; the old copy stays readable. */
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

/** A 409 counts as reached: the server already holds a newer read. */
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
              completed: finished || current.serverProgress?.completed === true,
              readDate: entry.modified,
            },
          }
        : current,
    );
  }
  if (finished && store.get(downloadSettingsAtom).deleteAfterReading) {
    void removeReadDownload(entry.bookId);
  }
};

/** The bridge's downloads left the index in a migration; their files go too. */
const purgeDroppedDownloads = () => {
  if (!storage.getBoolean(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY)) return;
  if (expoChapterFiles.removeAll()) {
    storage.remove(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY);
    writeInfoLog("Manhwa downloads: deleted the bridge's chapter files");
  }
};

/** So no other account can ever read them. */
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

export const hasSpaceFor = (bytes: number): boolean =>
  expoChapterFiles.freeBytes() >= bytes + MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES;

/** From the image lists; a list that did not load counts in `unknown`. */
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

/** From its downloaded chapters: counts are of what is on this device. */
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

export const savedCoverUri = (seriesId: string): string | undefined =>
  withOwner((owner) => expoChapterFiles.savedCoverUri(owner, seriesId));

/** First NetInfo read, so the blocker is right before the first event. */
export const refreshNetworkState = async () => {
  setNetworkState(await NetInfo.fetch());
};
