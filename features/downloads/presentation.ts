import type { TFunction } from "i18next";
import type { DownloadStatus } from "@/design/components/downloadAccessibility";
import { formatBytes } from "@/features/manhwa/downloads/selection";
import type {
  CardImage,
  CardKind,
  CardModel,
  MediaKind,
} from "@/utils/media/cardModel";
import {
  chapterLabel,
  episodePosition,
  mediaLabel,
  newBadgeLabel,
  spoken,
  timeLeft,
} from "@/utils/media/format";
import {
  type HubJob,
  type QueueRow,
  type StorageUse,
  type StoredTitle,
  sumBytes,
} from "./model";

export interface QueueRowText {
  /** Which unit: "S2 · E4 · The Undertow", "Chapters 54–57". */
  detail: string;
  /** How far: "1.3 of 2.1 GB", "12 of 61 pages", "Waiting for Wi-Fi". */
  meta: string;
  metaTone: "normal" | "waiting" | "danger";
  status: DownloadStatus;
  progress: number;
  hint?: string;
}

const CONTROL: Record<HubJob["state"], DownloadStatus> = {
  queued: "queued",
  downloading: "downloading",
  paused: "paused",
  waitingForWifi: "waitingForWifi",
  failed: "failed",
  done: "done",
};

const unitDetail = (t: TFunction, row: QueueRow): string => {
  const lead = row.jobs[0];
  if (lead.engine === "chapter") {
    if (row.jobs.length === 1) return chapterLabel(t, lead.chapterNumber ?? "");
    const numbers = row.jobs.map((job) => job.chapterNumber ?? "");
    // A row can skip a chapter in another state, so a range only when none is
    // missing.
    const values = numbers.map(Number);
    const contiguous = values.every(
      (value, index) =>
        Number.isInteger(value) &&
        (index === 0 || value === values[index - 1] + 1),
    );
    return contiguous
      ? t("adafin.media.chapters_range", {
          first: numbers[0],
          last: numbers[numbers.length - 1],
        })
      : t("adafin.media.chapters_list", { numbers: numbers.join(", ") });
  }
  const item = lead.item;
  if (lead.kind === "episode" && row.jobs.length > 1)
    return episodesDetail(t, row);
  if (lead.kind === "episode" && item) {
    return [
      episodePosition(t, item.ParentIndexNumber, item.IndexNumber),
      item.Name,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (lead.kind === "movie") return mediaLabel(t, "movie");
  return item?.Name ?? "";
};

/** "S2 · E7–E12" for a season's run, else "6 episodes". */
const episodesDetail = (t: TFunction, row: QueueRow): string => {
  const items = row.jobs.map((job) => job.item);
  const season = items[0]?.ParentIndexNumber;
  const numbers = items.map((item) => item?.IndexNumber);
  const run =
    season != null &&
    items.every((item) => item?.ParentIndexNumber === season) &&
    numbers.every(
      (value, index) =>
        value != null &&
        (index === 0 || value === (numbers[index - 1] ?? Number.NaN) + 1),
    );
  return run
    ? t("adafin.media.episodes_range", {
        season,
        first: numbers[0],
        last: numbers[numbers.length - 1],
      })
    : t("adafin.media.episodes_count", { count: row.jobs.length });
};

/**
 * One download of a grouped row, for its list: "S2 · E7 · eps2.5_h4ndshake.sme",
 * "Chapter 55"; a running one with its percent.
 */
export const jobLabel = (t: TFunction, job: HubJob): string => {
  const label = unitDetail(t, { key: job.key, jobs: [job] });
  return job.state === "downloading" && job.progress > 0
    ? `${label} · ${Math.round(job.progress * 100)}%`
    : label;
};

const bytesText = (
  t: TFunction,
  bytes: { done: number; total?: number } | undefined,
): string | undefined => {
  if (!bytes || bytes.done <= 0) return undefined;
  return bytes.total
    ? t("adafin.hub.bytes_progress", {
        done: formatBytes(bytes.done),
        total: formatBytes(bytes.total),
      })
    : formatBytes(bytes.done);
};

const bytesLine = (t: TFunction, job: HubJob): string | undefined =>
  bytesText(t, job.bytes);

/**
 * The Downloading header's caption: the speed, and with several downloads
 * running their bytes together, "1.2 of 4.8 GB · 3.1 MB/s".
 */
export const downloadingCaption = (
  t: TFunction,
  jobs: readonly HubJob[],
  speed: number | undefined,
): string | undefined => {
  const running = jobs.filter(
    (job) => job.state === "downloading" && job.engine === "video",
  );
  const bytes =
    running.length > 1 ? bytesText(t, sumBytes(running)) : undefined;
  return (
    [bytes, speed !== undefined ? speedText(t, speed) : undefined]
      .filter(Boolean)
      .join(" · ") || undefined
  );
};

const waitLine = (t: TFunction, job: HubJob): string => {
  switch (job.wait) {
    case "offline":
      return t("adafin.downloads.blocker.offline");
    case "session":
      return t("adafin.downloads.blocker.no_session");
    case "signedOut":
      return t("adafin.downloads.blocker.signed_out");
    default:
      return t("adafin.hub.queued");
  }
};

export const queueRowText = (t: TFunction, row: QueueRow): QueueRowText => {
  const lead = row.jobs[0];
  const status = CONTROL[lead.state];
  const detail = unitDetail(t, row);
  const base = { detail, status, progress: lead.progress };
  switch (lead.state) {
    case "downloading": {
      if (row.jobs.length > 1) {
        const bytes = sumBytes(row.jobs);
        return {
          ...base,
          progress: bytes.total
            ? Math.min(1, bytes.done / bytes.total)
            : row.jobs.reduce((sum, job) => sum + job.progress, 0) /
              row.jobs.length,
          meta: [
            t("adafin.hub.downloading_count", { count: row.jobs.length }),
            bytesText(t, bytes),
          ]
            .filter(Boolean)
            .join(" · "),
          metaTone: "normal",
          hint: t("adafin.hub.hint_pause"),
        };
      }
      return {
        ...base,
        meta:
          (lead.pages
            ? t("adafin.downloads.page_progress", lead.pages)
            : bytesLine(t, lead)) ?? t("adafin.downloads.status.downloading"),
        metaTone: "normal",
        hint: t("adafin.hub.hint_pause"),
      };
    }
    case "queued":
      return {
        ...base,
        meta:
          row.jobs.length > 1 && !lead.wait
            ? t("adafin.hub.queued_count", { count: row.jobs.length })
            : waitLine(t, lead),
        metaTone: "normal",
        hint: t("adafin.hub.hint_pause"),
      };
    case "waitingForWifi":
      return {
        ...base,
        meta: t("adafin.downloads.blocker.wifi_only"),
        metaTone: "waiting",
        hint: t("adafin.hub.hint_pause"),
      };
    case "paused":
      return {
        ...base,
        meta: t("adafin.hub.paused"),
        metaTone: "normal",
        hint: t("adafin.hub.hint_resume"),
      };
    case "failed":
      return {
        ...base,
        meta:
          lead.engine === "chapter"
            ? t(`adafin.downloads.failure.${lead.failure ?? "failed"}`)
            : lead.videoFailure && lead.videoFailure !== "other"
              ? t(`adafin.hub.video_failure.${lead.videoFailure}`)
              : t("adafin.downloads.status.failed"),
        metaTone: "danger",
        hint: t("adafin.hub.hint_retry"),
      };
    case "done":
      return {
        ...base,
        meta: t("adafin.downloads.status.complete"),
        metaTone: "normal",
      };
  }
};

/** "3 episodes · 6.2 GB", "23 chapters · 412 MB", "Movie · 4.1 GB". */
const titleSubtitle = (t: TFunction, title: StoredTitle): string => {
  const size = formatBytes(title.bytes);
  switch (title.kind) {
    case "show":
      return t("adafin.hub.episodes_size", { count: title.units, size });
    case "manhwa":
      return t("adafin.hub.chapters_size", { count: title.units, size });
    case "movie":
      return t("adafin.hub.movie_size", { size });
    case "music":
      return title.downloading
        ? t("adafin.downloads.status.downloading")
        : t("adafin.hub.songs_size", { count: title.units, size });
    default:
      return size;
  }
};

export interface TitleImages {
  poster?: Pick<CardImage, "uri" | "headers" | "blurhash">;
}

const CARD_KIND: Record<MediaKind, CardKind> = {
  movie: "movie",
  show: "series",
  manhwa: "manhwa",
  music: "album",
};

export const titleCard = (
  t: TFunction,
  title: StoredTitle,
  images: TitleImages,
): CardModel => {
  const media: MediaKind =
    title.kind === "manhwa" || title.kind === "show" || title.kind === "music"
      ? title.kind
      : "movie";
  // Only songs can be without a name.
  const name = title.title || t("adafin.hub.unnamed_songs");
  const subtitle = titleSubtitle(t, title);
  const newLabel = newBadgeLabel(t, title.newCount);
  const image = (aspect: number): CardImage => ({
    ...images.poster,
    aspect,
    // A cover is square: whole on its blurred copy in either shape.
    fit: aspect < 1 && media !== "music" ? "fill" : "inset",
  });
  return {
    id: title.key,
    kind: CARD_KIND[media],
    mediaKind: media,
    mediaLabel: mediaLabel(t, media),
    title: name,
    subtitle,
    poster: image(2 / 3),
    wide: image(16 / 9),
    badges: {
      newCount: title.newCount,
      newLabel,
      downloaded: false,
      finished: title.finished,
    },
    accessibilityLabel: spoken(
      name,
      title.artist,
      mediaLabel(t, media),
      subtitle,
      newLabel,
      title.finished &&
        t(media === "manhwa" ? "adafin.media.read" : "adafin.media.watched"),
    ),
  };
};

export const storageText = (
  t: TFunction,
  storage: StorageUse,
  withChapters: boolean,
) => {
  const { videoBytes, chapterBytes, musicBytes } = storage;
  const used = formatBytes(storage.usedBytes);
  // Large text breaks the line between the parts, not inside one.
  const part = (key: string, bytes: number) =>
    t(key, { size: formatBytes(bytes) }).replaceAll(" ", "\u00a0");
  const free = formatBytes(storage.freeBytes);
  const chapters = withChapters || chapterBytes > 0;
  const parts = [
    // Someone who only keeps music needs no "Video 0 KB".
    videoBytes > 0 || musicBytes === 0
      ? part("adafin.hub.storage_video", videoBytes)
      : undefined,
    chapters && (chapterBytes > 0 || musicBytes === 0)
      ? part("adafin.hub.storage_chapters", chapterBytes)
      : undefined,
    musicBytes > 0 ? part("adafin.hub.storage_music", musicBytes) : undefined,
  ].filter((part) => part !== undefined);
  return {
    used,
    lines: [
      parts.join(" · "),
      t("adafin.downloads.space_free", { size: free }),
    ],
    accessibilityLabel: t("adafin.hub.storage_spoken", {
      used,
      parts: parts.join(", "),
      free,
    }),
  };
};

/** "2.4 MB/s" */
export const speedText = (t: TFunction, bytesPerSecond: number): string =>
  t("adafin.hub.speed", { size: speedSize(bytesPerSecond) });

/** One decimal under 10 of a unit ("2.4 MB"), whole above ("24 MB"). */
const speedSize = (bytesPerSecond: number): string => {
  const units = ["KB", "MB", "GB"];
  let value = Math.max(0, bytesPerSecond) / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 && unit > 0 ? 1 : 0)} ${units[unit]}`;
};

/** "2.4 MB/s · 6 min left", or the speed alone with no total (a transcode). */
export const rateText = (
  t: TFunction,
  rate: { speed: number; secondsLeft?: number },
): string => {
  const speed = speedText(t, rate.speed);
  if (rate.secondsLeft === undefined || !Number.isFinite(rate.secondsLeft)) {
    return speed;
  }
  const minutes = Math.max(1, Math.ceil(rate.secondsLeft / 60));
  return `${speed} · ${timeLeft(t, minutes)}`;
};
