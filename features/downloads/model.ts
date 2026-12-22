// What Downloads shows of both engines, as pure functions of their state.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type {
  DownloadRecord,
  FailReason,
} from "@/features/manhwa/downloads/downloadIndex";
import type {
  Blocker,
  DownloadProgress,
} from "@/features/manhwa/downloads/engine";
import type { KeptSong } from "@/providers/AudioStorage/types";
import type { DownloadedItem, JobStatus } from "@/providers/Downloads/types";

export type HubEngine = "video" | "chapter";

export type HubState =
  | "queued"
  | "downloading"
  | "paused"
  | "waitingForWifi"
  | "failed"
  | "done";

/** Why a queued job waits, when it is not the Wi-Fi rule or a pause. */
export type HubWait = "offline" | "session" | "signedOut";

/**
 * Why the hub took a video download off the network: "wifi" only on builds
 * without the native cellular rule.
 */
export type ParkReason = "user" | "all" | "wifi";

export interface HubJob {
  /** Unique across both engines: `video:<item id>`, `chapter:<book id>`. */
  key: string;
  engine: HubEngine;
  unitId: string;
  /** The series, the movie or the manhwa series. */
  titleId: string;
  kind: "episode" | "movie" | "chapter" | "other";
  title: string;
  state: HubState;
  wait?: HubWait;
  /** A chapter's; a video's is `videoFailure`. */
  failure?: FailReason;
  videoFailure?: JobStatus["failure"];
  /** 0–1. */
  progress: number;
  bytes?: { done: number; total?: number };
  pages?: { done: number; total: number };
  /** Milliseconds; the queue runs oldest first. */
  queuedAt: number;
  item?: BaseItemDto;
  chapterNumber?: string;
  coverUrl?: string;
}

export interface VideoRule {
  pausedAll: boolean;
  /** Cellular, or metered, with "Download on cellular" off. */
  wifiHold: boolean;
}

export interface ParkedVideo {
  itemId: string;
  reason: ParkReason;
  parkedAt: string;
  item: BaseItemDto;
  /** Bytes it had when parked; the transfer starts again from 0. */
  bytesDone?: number;
}

export interface FailedVideo {
  itemId: string;
  failedAt: string;
  item: BaseItemDto;
  /** Missing on failures kept before it existed. */
  failure?: JobStatus["failure"];
  /**
   * It broke on leaving Wi-Fi or the network, and is retried by itself when
   * that comes back.
   */
  waitsFor?: "wifi" | "network";
}

const videoKind = (item: BaseItemDto): HubJob["kind"] =>
  item.Type === "Episode"
    ? "episode"
    : item.Type === "Movie"
      ? "movie"
      : "other";

const videoBase = (itemId: string, item: BaseItemDto) => ({
  key: `video:${itemId}`,
  engine: "video" as const,
  unitId: itemId,
  titleId: (item.Type === "Episode" ? item.SeriesId : item.Id) ?? itemId,
  kind: videoKind(item),
  title:
    (item.Type === "Episode" ? item.SeriesName : item.Name) ?? item.Name ?? "",
  item,
});

const time = (value: Date | string | undefined): number => {
  const ms = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(ms) ? ms : 0;
};

export const videoJob = (process: JobStatus, rule: VideoRule): HubJob => {
  const total =
    process.estimatedTotalSizeBytes && process.estimatedTotalSizeBytes > 0
      ? process.estimatedTotalSizeBytes
      : undefined;
  const base = {
    ...videoBase(process.id, process.item),
    progress: Math.min(1, Math.max(0, (process.progress ?? 0) / 100)),
    bytes:
      process.bytesDownloaded !== undefined
        ? { done: process.bytesDownloaded, total }
        : undefined,
    queuedAt: time(process.timestamp),
  };
  switch (process.status) {
    case "completed":
      return { ...base, state: "done", progress: 1 };
    case "error":
      return { ...base, state: "failed", videoFailure: process.failure };
    default:
      // On iOS native holds a task that may not use the current network.
      if (rule.pausedAll) return { ...base, state: "paused" };
      if (rule.wifiHold) return { ...base, state: "waitingForWifi" };
      // A relaunch restores a running job as queued after its started event
      // fired; bytes mean downloading.
      return {
        ...base,
        state:
          process.status === "downloading" || (process.bytesDownloaded ?? 0) > 0
            ? "downloading"
            : "queued",
      };
  }
};

const parkedVideoJob = (parked: ParkedVideo, rule: VideoRule): HubJob => ({
  ...videoBase(parked.itemId, parked.item),
  // Parked for Wi-Fi but paused since: the pause is what the user has to undo.
  state:
    parked.reason === "wifi" && !rule.pausedAll ? "waitingForWifi" : "paused",
  progress: 0,
  bytes:
    parked.bytesDone !== undefined ? { done: parked.bytesDone } : undefined,
  queuedAt: time(parked.parkedAt),
});

const failedVideoJob = (failed: FailedVideo): HubJob => ({
  ...videoBase(failed.itemId, failed.item),
  ...(failed.waitsFor === "wifi"
    ? { state: "waitingForWifi" as const }
    : failed.waitsFor === "network"
      ? { state: "queued" as const, wait: "offline" as const }
      : { state: "failed" as const, videoFailure: failed.failure }),
  progress: 0,
  queuedAt: time(failed.failedAt),
});

/**
 * One job per item: a live job wins over a parked or failed one, except the
 * engine's lingering failed card.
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
    if (process.status === "error" && noted.has(process.id)) continue;
    jobs.set(process.id, videoJob(process, rule));
  }
  return waitingInSession([...jobs.values()]);
};

/**
 * iOS hands downloads to its session as they are queued and the session runs
 * several at once, so a started one may not have sent a byte yet: while others
 * are receiving, it waits like a queued one.
 */
const waitingInSession = (jobs: HubJob[]): HubJob[] => {
  const sending = jobs.some(
    (job) => job.state === "downloading" && (job.bytes?.done ?? 0) > 0,
  );
  if (!sending) return jobs;
  return jobs.map((job) =>
    job.state === "downloading" && (job.bytes?.done ?? 0) === 0
      ? { ...job, state: "queued" }
      : job,
  );
};

/** Bytes over several downloads; the total only when every one has one. */
export const sumBytes = (
  jobs: readonly HubJob[],
): { done: number; total?: number } => {
  let done = 0;
  let total: number | undefined = 0;
  for (const job of jobs) {
    done += job.bytes?.done ?? 0;
    total =
      total !== undefined && job.bytes?.total
        ? total + job.bytes.total
        : undefined;
  }
  return total ? { done, total } : { done };
};

const WAITS: Partial<Record<Blocker, HubWait>> = {
  offline: "offline",
  no_session: "session",
  signed_out: "signedOut",
};

/** Undefined for a chapter only on disk; a queued one shows the blocker. */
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

/** Running first, failed last, the rest by age. */
const STATE_ORDER: Record<HubState, number> = {
  downloading: 0,
  queued: 1,
  waitingForWifi: 1,
  paused: 1,
  failed: 2,
  done: 3,
};

const sortQueue = (jobs: readonly HubJob[]): HubJob[] =>
  [...jobs].sort(
    (a, b) =>
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      a.queuedAt - b.queuedAt ||
      a.key.localeCompare(b.key),
  );

export interface QueueRow {
  key: string;
  jobs: HubJob[];
}

/**
 * Adjacent waiting chapters, or episodes (running ones too), of one series in
 * the same state share a row; the rest get their own.
 */
export const queueRows = (jobs: readonly HubJob[]): QueueRow[] => {
  const rows: QueueRow[] = [];
  for (const job of sortQueue(jobs)) {
    const last = rows[rows.length - 1];
    const lead = last?.jobs[0];
    // Episodes download side by side, so running ones share a row too;
    // chapters download one at a time.
    const groupable =
      (job.engine === "chapter" || job.kind === "episode") &&
      (job.state !== "downloading" || job.engine === "video") &&
      job.state !== "failed" &&
      job.state !== "done";
    if (
      groupable &&
      lead &&
      lead.engine === job.engine &&
      lead.kind === job.kind &&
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

export const pendingJobs = (jobs: readonly HubJob[]) =>
  jobs.filter((job) => job.state !== "done");

export type StoredKind = "movie" | "show" | "manhwa" | "music" | "other";

/** A downloaded title in Ready offline. */
export interface StoredTitle {
  /** Unique across the engines: `video:<id>`, `manhwa:<series id>`, `music:<album id>`. */
  key: string;
  engine: HubEngine | "song";
  kind: StoredKind;
  titleId: string;
  title: string;
  /** Downloaded episodes, chapters or songs; 1 for a movie. */
  units: number;
  unitIds: string[];
  /** The watched or read ones among them. */
  finishedIds: string[];
  bytes: number;
  /** Downloaded units not started yet. */
  newCount: number;
  finished: boolean;
  /** A movie, an episode of the show or a song of the album, for its artwork and its year. */
  item?: BaseItemDto;
  /** Who made an album. */
  artist?: string;
  /** Some of an album's songs are still on their way. */
  downloading?: boolean;
}

const itemBytes = (entry: DownloadedItem) =>
  (entry.videoFileSize ?? 0) + (entry.trickPlayData?.size ?? 0);

const isUnstarted = (item: BaseItemDto) =>
  !item.UserData?.Played && !(item.UserData?.PlaybackPositionTicks ?? 0);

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
      finishedIds: [],
      bytes: 0,
      newCount: 0,
      finished: true,
      item,
    };
    current.units += 1;
    current.unitIds.push(item.Id);
    current.bytes += itemBytes(entry);
    if (isEpisode && isUnstarted(item)) current.newCount += 1;
    if (item.UserData?.Played) current.finishedIds.push(item.Id);
    else current.finished = false;
    titles.set(key, current);
  }
  return [...titles.values()];
};

/**
 * `isRead` and `isStarted` also check the progress queue: an offline read is
 * not on the record yet.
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
      finishedIds: [],
      bytes: 0,
      newCount: 0,
      finished: true,
    };
    const read = isRead(record);
    current.units += 1;
    current.unitIds.push(record.bookId);
    current.bytes += record.copy.sizeBytes;
    if (!read && !isStarted(record)) current.newCount += 1;
    if (read) current.finishedIds.push(record.bookId);
    else current.finished = false;
    if (!current.title) current.title = record.seriesTitle;
    titles.set(key, current);
  }
  return [...titles.values()];
};

/** The album a song is listed under, or the song itself without one. */
export const musicTitleId = (item: BaseItemDto): string | undefined =>
  item.AlbumId ?? item.Id;

/** Not a real id: the songs nothing is known of but their files. */
const UNNAMED_SONGS = "";

/**
 * Downloaded songs under their albums. Those whose details are not known (from
 * an older version, or gone from the server) are one title without a name or an
 * item, so that they are counted and can be removed.
 */
export const songTitles = (songs: readonly KeptSong[]): StoredTitle[] => {
  const titles = new Map<string, StoredTitle>();
  for (const { itemId, item, size, downloading } of songs) {
    const titleId = (item && musicTitleId(item)) ?? UNNAMED_SONGS;
    const key = `music:${titleId}`;
    const current = titles.get(key) ?? {
      key,
      engine: "song" as const,
      kind: "music" as const,
      titleId,
      title: (item?.AlbumId && item.Album) || item?.Name || "",
      units: 0,
      unitIds: [],
      finishedIds: [],
      bytes: 0,
      newCount: 0,
      finished: false,
      item,
      artist: item?.AlbumArtist || item?.Artists?.join(", ") || undefined,
      downloading: false,
    };
    current.unitIds.push(itemId);
    current.bytes += size;
    if (downloading) current.downloading = true;
    else current.units += 1;
    titles.set(key, current);
  }
  return [...titles.values()];
};

/** One downloaded album's songs, in its own order. */
export const songsOfTitle = (
  songs: readonly KeptSong[],
  titleId: string,
): BaseItemDto[] =>
  songs
    .flatMap(({ item }) =>
      item && musicTitleId(item) === titleId ? [item] : [],
    )
    .sort(
      (a, b) =>
        (a.ParentIndexNumber ?? 1) - (b.ParentIndexNumber ?? 1) ||
        (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0) ||
        (a.Name ?? "").localeCompare(b.Name ?? ""),
    );

/** Finished videos, split by whether their progress still waits to be sent. */
export const splitUnsynced = (
  finishedIds: readonly string[],
  unsent: Readonly<Record<string, unknown>>,
): { remove: string[]; keep: string[] } => ({
  remove: finishedIds.filter((id) => !(id in unsent)),
  keep: finishedIds.filter((id) => id in unsent),
});

/** A to Z, as the Read tab sorts; what has no name comes last. */
export const storedTitles = (
  video: readonly StoredTitle[],
  chapters: readonly StoredTitle[],
  music: readonly StoredTitle[] = [],
): StoredTitle[] =>
  [...video, ...chapters, ...music].sort(
    (a, b) =>
      Number(!a.title) - Number(!b.title) ||
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) ||
      a.key.localeCompare(b.key),
  );

export interface StorageUse {
  videoBytes: number;
  chapterBytes: number;
  musicBytes: number;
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
  let musicBytes = 0;
  for (const title of titles) {
    if (title.engine === "video") videoBytes += title.bytes;
    else if (title.engine === "song") musicBytes += title.bytes;
    else chapterBytes += title.bytes;
  }
  const usedBytes = videoBytes + chapterBytes + musicBytes;
  return {
    videoBytes,
    chapterBytes,
    musicBytes,
    usedBytes,
    freeBytes: Math.max(0, disk.freeBytes),
    fraction:
      disk.totalBytes > 0 ? Math.min(1, usedBytes / disk.totalBytes) : 0,
  };
};
