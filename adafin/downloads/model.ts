/**
 * The downloads hub's one model (design brief §4, §6.3): what Downloads shows
 * of both engines, built from their own state with no engine knowing about
 * it. Pure functions of plain data, so the mapping is tested without either
 * engine running.
 *
 * - Video: upstream's in-memory jobs (`processesAtom`), the downloads the hub
 *   took off the network (`parked.ts`), the failures it kept for Retry
 *   (`failedVideos.ts`), and the downloads database.
 * - Chapters: M4's index records, the engine's blocker and live page counts.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type {
  DownloadRecord,
  FailReason,
} from "@/adafin/manhwa/downloads/downloadIndex";
import type {
  Blocker,
  DownloadProgress,
} from "@/adafin/manhwa/downloads/engine";
import type { DownloadedItem, JobStatus } from "@/providers/Downloads/types";

export type HubEngine = "video" | "chapter";

/** The download states of design brief §4.5, plus paused. */
export type HubState =
  | "queued"
  | "downloading"
  | "paused"
  | "waitingForWifi"
  | "failed"
  | "done";

/** Why a queued job waits, when it is not the Wi-Fi rule or a pause. */
export type HubWait = "offline" | "session" | "signedOut";

/** Why the hub took a video download off the network. */
export type ParkReason =
  /** The user paused this one. */
  | "user"
  /** Pause all. */
  | "all"
  /** Cellular with "Download on cellular" off, on a build without the native rule. */
  | "wifi";

export interface HubJob {
  /** Unique across both engines: `video:<item id>`, `chapter:<book id>`. */
  key: string;
  engine: HubEngine;
  /** The engine's own id: the Jellyfin item, or the Komga book. */
  unitId: string;
  /** The title the unit belongs to: the series, the movie, the manhwa series. */
  titleId: string;
  kind: "episode" | "movie" | "chapter" | "other";
  /** The title's name. */
  title: string;
  state: HubState;
  wait?: HubWait;
  /** A video failure has no reason the hub can name; a chapter's does. */
  failure?: FailReason;
  /** 0–1. */
  progress: number;
  bytes?: { done: number; total?: number };
  pages?: { done: number; total: number };
  /** Milliseconds; the queue runs oldest first. */
  queuedAt: number;
  /** Video: the item, for its artwork and its S·E line. */
  item?: BaseItemDto;
  /** Chapter: its number and its series' cover on the server. */
  chapterNumber?: string;
  coverUrl?: string;
}

/** What makes video downloads wait, from the settings and the network. */
export interface VideoRule {
  /** Pause all is on. */
  pausedAll: boolean;
  /** Cellular, or metered, with "Download on cellular" off. */
  wifiHold: boolean;
}

export interface ParkedVideo {
  itemId: string;
  reason: ParkReason;
  parkedAt: string;
  item: BaseItemDto;
  /** Bytes it had when it was parked; the transfer starts again from 0. */
  bytesDone?: number;
}

export interface FailedVideo {
  itemId: string;
  failedAt: string;
  item: BaseItemDto;
  /**
   * The transfer broke as the phone left Wi-Fi (onto cellular with the rule
   * on) or lost the network: it waits for that and is retried by itself.
   */
  waitsFor?: "wifi" | "network";
}

const videoKind = (item: BaseItemDto): HubJob["kind"] =>
  item.Type === "Episode"
    ? "episode"
    : item.Type === "Movie"
      ? "movie"
      : "other";

const videoTitle = (item: BaseItemDto) =>
  (item.Type === "Episode" ? item.SeriesName : item.Name) ?? item.Name ?? "";

const videoTitleId = (item: BaseItemDto, fallback: string) =>
  (item.Type === "Episode" ? item.SeriesId : item.Id) ?? fallback;

const time = (value: Date | string | undefined): number => {
  const ms = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(ms) ? ms : 0;
};

/** One of upstream's in-memory jobs. */
export const videoJob = (process: JobStatus, rule: VideoRule): HubJob => {
  const total =
    process.estimatedTotalSizeBytes && process.estimatedTotalSizeBytes > 0
      ? process.estimatedTotalSizeBytes
      : undefined;
  const base = {
    key: `video:${process.id}`,
    engine: "video" as const,
    unitId: process.id,
    titleId: videoTitleId(process.item, process.id),
    kind: videoKind(process.item),
    title: videoTitle(process.item),
    progress: Math.min(1, Math.max(0, (process.progress ?? 0) / 100)),
    bytes:
      process.bytesDownloaded !== undefined
        ? { done: process.bytesDownloaded, total }
        : undefined,
    queuedAt: time(process.timestamp),
    item: process.item,
  };
  switch (process.status) {
    case "completed":
      return { ...base, state: "done", progress: 1 };
    case "error":
      return { ...base, state: "failed" };
    default:
      // Native holds a task that may not use the network it is on (iOS from
      // M12): it is waiting for Wi-Fi, whatever upstream calls it. A job
      // still in memory under Pause all is being taken off the network.
      if (rule.pausedAll) return { ...base, state: "paused" };
      if (rule.wifiHold) return { ...base, state: "waitingForWifi" };
      // Bytes arriving is a download, whatever the status says: after a
      // relaunch upstream restores a re-enqueued job as queued, and the
      // started event that would move it on came before the job was back.
      return {
        ...base,
        state:
          process.status === "downloading" || (process.bytesDownloaded ?? 0) > 0
            ? "downloading"
            : "queued",
      };
  }
};

/** A video download the hub took off the network. */
export const parkedVideoJob = (
  parked: ParkedVideo,
  rule: VideoRule,
): HubJob => ({
  key: `video:${parked.itemId}`,
  engine: "video",
  unitId: parked.itemId,
  titleId: videoTitleId(parked.item, parked.itemId),
  kind: videoKind(parked.item),
  title: videoTitle(parked.item),
  // Parked for the Wi-Fi rule but paused since: the pause is what the user
  // has to undo.
  state:
    parked.reason === "wifi" && !rule.pausedAll ? "waitingForWifi" : "paused",
  progress: 0,
  bytes:
    parked.bytesDone !== undefined ? { done: parked.bytesDone } : undefined,
  queuedAt: time(parked.parkedAt),
  item: parked.item,
});

export const failedVideoJob = (failed: FailedVideo): HubJob => ({
  key: `video:${failed.itemId}`,
  engine: "video",
  unitId: failed.itemId,
  titleId: videoTitleId(failed.item, failed.itemId),
  kind: videoKind(failed.item),
  title: videoTitle(failed.item),
  ...(failed.waitsFor === "wifi"
    ? { state: "waitingForWifi" as const }
    : failed.waitsFor === "network"
      ? { state: "queued" as const, wait: "offline" as const }
      : { state: "failed" as const }),
  progress: 0,
  queuedAt: time(failed.failedAt),
  item: failed.item,
});

/**
 * Every video job, one per item: a live job wins over a parked or failed
 * one for the same item (the user started it again), except upstream's
 * lingering failed card.
 */
export const videoJobs = (
  processes: readonly JobStatus[],
  parked: readonly ParkedVideo[],
  failed: readonly FailedVideo[],
  rule: VideoRule,
): HubJob[] => {
  const jobs = new Map<string, HubJob>();
  for (const entry of failed) jobs.set(entry.itemId, failedVideoJob(entry));
  for (const entry of parked) {
    jobs.set(entry.itemId, parkedVideoJob(entry, rule));
  }
  const noted = new Set(failed.map((entry) => entry.itemId));
  for (const process of processes) {
    // Upstream keeps a failed card for a few seconds; the hub's note of the
    // failure says more (it may be waiting for Wi-Fi).
    if (process.status === "error" && noted.has(process.id)) continue;
    jobs.set(process.id, videoJob(process, rule));
  }
  return [...jobs.values()];
};

const WAITS: Partial<Record<Blocker, HubWait>> = {
  offline: "offline",
  no_session: "session",
  signed_out: "signedOut",
};

/**
 * One chapter's job; undefined for a chapter that is only on disk. A queued
 * chapter takes the engine's blocker: the Wi-Fi rule and Pause all are
 * states of their own, the rest is why it waits.
 */
export const chapterJob = (
  record: DownloadRecord,
  blocker: Blocker | undefined,
  live: DownloadProgress | undefined,
): HubJob | undefined => {
  const { job } = record;
  if (!job) return undefined;
  const pages = live ? { done: live.done, total: live.total } : undefined;
  const base = {
    key: `chapter:${record.bookId}`,
    engine: "chapter" as const,
    unitId: record.bookId,
    titleId: record.seriesId,
    kind: "chapter" as const,
    title: record.seriesTitle,
    progress: pages?.total ? Math.min(1, pages.done / pages.total) : 0,
    pages,
    ...(live?.bytes ? { bytes: live.bytes } : {}),
    queuedAt: time(job.queuedAt),
    chapterNumber: record.number,
    coverUrl: record.coverUrl,
  };
  switch (job.state) {
    case "failed":
      return { ...base, state: "failed", failure: job.reason ?? "failed" };
    case "paused":
      return { ...base, state: "paused" };
    case "downloading":
      return { ...base, state: "downloading" };
    case "queued":
      if (blocker === "wifi_only") return { ...base, state: "waitingForWifi" };
      if (blocker === "paused") return { ...base, state: "paused" };
      return {
        ...base,
        state: "queued",
        ...(blocker && WAITS[blocker] ? { wait: WAITS[blocker] } : {}),
      };
  }
};

export const chapterJobs = (
  records: readonly DownloadRecord[],
  blocker: Blocker | undefined,
  live: (bookId: string) => DownloadProgress | undefined,
): HubJob[] =>
  records.flatMap((record) => {
    const job = chapterJob(record, blocker, live(record.bookId));
    return job ? [job] : [];
  });

/** The order of the queue: running first, failed last, the rest by age. */
const STATE_ORDER: Record<HubState, number> = {
  downloading: 0,
  queued: 1,
  waitingForWifi: 1,
  paused: 1,
  failed: 2,
  done: 3,
};

export const sortQueue = (jobs: readonly HubJob[]): HubJob[] =>
  [...jobs].sort(
    (a, b) =>
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      a.queuedAt - b.queuedAt ||
      a.key.localeCompare(b.key),
  );

/** One row of the Downloading section: a job, or chapters of one series. */
export interface QueueRow {
  key: string;
  jobs: HubJob[];
}

/**
 * The queue as rows (mockup B: "Chapters 54–57 · 4 queued"): chapters of the
 * same series next to each other in the same waiting state share a row. A
 * running or failed chapter keeps its own, as does every video.
 */
export const queueRows = (jobs: readonly HubJob[]): QueueRow[] => {
  const rows: QueueRow[] = [];
  for (const job of sortQueue(jobs)) {
    const last = rows[rows.length - 1];
    const lead = last?.jobs[0];
    const groupable =
      job.engine === "chapter" &&
      job.state !== "downloading" &&
      job.state !== "failed" &&
      job.state !== "done";
    if (
      groupable &&
      lead &&
      lead.engine === "chapter" &&
      lead.titleId === job.titleId &&
      lead.state === job.state &&
      lead.wait === job.wait
    ) {
      last.jobs.push(job);
      last.key = `${lead.key}+${last.jobs.length}`;
    } else {
      rows.push({ key: job.key, jobs: [job] });
    }
  }
  return rows;
};

/** Jobs the Downloading count and Pause all are about (not the done ones). */
export const pendingJobs = (jobs: readonly HubJob[]) =>
  jobs.filter((job) => job.state !== "done");

// ------------------------------------------------------------ ready offline

export type StoredKind = "movie" | "show" | "manhwa" | "other";

/** A downloaded title in Ready offline, from either engine. */
export interface StoredTitle {
  /** Unique across both engines: `video:<id>`, `manhwa:<series id>`. */
  key: string;
  engine: HubEngine;
  kind: StoredKind;
  /** The series, movie or manhwa series id: what a tap opens. */
  titleId: string;
  title: string;
  /** Downloaded episodes or chapters; 1 for a movie. */
  units: number;
  /** The units' ids: what removing the title deletes. */
  unitIds: string[];
  bytes: number;
  /** Downloaded units not started yet: the card's "N new". */
  newCount: number;
  /** Every downloaded unit watched or read. */
  finished: boolean;
  /** A movie or an episode of the show, for its artwork and its year. */
  item?: BaseItemDto;
}

const itemBytes = (entry: DownloadedItem) =>
  (entry.videoFileSize ?? 0) + (entry.trickPlayData?.size ?? 0);

const isUnstarted = (item: BaseItemDto) =>
  !item.UserData?.Played && !(item.UserData?.PlaybackPositionTicks ?? 0);

/** Downloaded videos as titles: one per movie, one per show. */
export const videoTitles = (
  downloaded: readonly DownloadedItem[],
): StoredTitle[] => {
  const titles = new Map<string, StoredTitle>();
  for (const entry of downloaded) {
    const { item } = entry;
    if (!item.Id) continue;
    const isEpisode = item.Type === "Episode" && Boolean(item.SeriesId);
    const titleId = isEpisode ? (item.SeriesId as string) : item.Id;
    const key = `video:${titleId}`;
    const current = titles.get(key) ?? {
      key,
      engine: "video" as const,
      kind: isEpisode
        ? ("show" as const)
        : item.Type === "Movie"
          ? ("movie" as const)
          : ("other" as const),
      titleId,
      title: (isEpisode ? item.SeriesName : item.Name) ?? "",
      units: 0,
      unitIds: [],
      bytes: 0,
      newCount: 0,
      finished: true,
      item,
    };
    current.units += 1;
    current.unitIds.push(item.Id);
    current.bytes += itemBytes(entry);
    if (isEpisode && isUnstarted(item)) current.newCount += 1;
    if (!item.UserData?.Played) current.finished = false;
    titles.set(key, current);
  }
  return [...titles.values()];
};

/**
 * Downloaded chapters as titles, one per series. `isRead` and `isStarted`
 * know the progress queue too (a read made offline is not on the record yet).
 */
export const chapterTitles = (
  records: readonly DownloadRecord[],
  isRead: (record: DownloadRecord) => boolean,
  isStarted: (record: DownloadRecord) => boolean,
): StoredTitle[] => {
  const titles = new Map<string, StoredTitle>();
  for (const record of records) {
    if (!record.copy) continue;
    const key = `manhwa:${record.seriesId}`;
    const current = titles.get(key) ?? {
      key,
      engine: "chapter" as const,
      kind: "manhwa" as const,
      titleId: record.seriesId,
      title: record.seriesTitle,
      units: 0,
      unitIds: [],
      bytes: 0,
      newCount: 0,
      finished: true,
    };
    const read = isRead(record);
    current.units += 1;
    current.unitIds.push(record.bookId);
    current.bytes += record.copy.sizeBytes;
    if (!read && !isStarted(record)) current.newCount += 1;
    if (!read) current.finished = false;
    if (!current.title) current.title = record.seriesTitle;
    titles.set(key, current);
  }
  return [...titles.values()];
};

/** Both engines' titles together, by title (A to Z, as the Read tab sorts). */
export const storedTitles = (
  video: readonly StoredTitle[],
  chapters: readonly StoredTitle[],
): StoredTitle[] =>
  [...video, ...chapters].sort(
    (a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) ||
      a.key.localeCompare(b.key),
  );

// ------------------------------------------------------------------ storage

export interface StorageUse {
  videoBytes: number;
  chapterBytes: number;
  usedBytes: number;
  freeBytes: number;
  /** Share of the device's space the downloads take (0–1). */
  fraction: number;
}

export const storageUse = (
  titles: readonly StoredTitle[],
  disk: { freeBytes: number; totalBytes: number },
): StorageUse => {
  let videoBytes = 0;
  let chapterBytes = 0;
  for (const title of titles) {
    if (title.engine === "video") videoBytes += title.bytes;
    else chapterBytes += title.bytes;
  }
  const usedBytes = videoBytes + chapterBytes;
  return {
    videoBytes,
    chapterBytes,
    usedBytes,
    freeBytes: Math.max(0, disk.freeBytes),
    fraction:
      disk.totalBytes > 0 ? Math.min(1, usedBytes / disk.totalBytes) : 0,
  };
};
