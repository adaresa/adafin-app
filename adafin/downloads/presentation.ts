/**
 * What Downloads says about a queue row and a downloaded title: the lines,
 * the control's state and the cards. Kept out of the screen so the wording
 * is tested.
 */
import type { TFunction } from "i18next";
import type { DownloadStatus } from "@/adafin/design/components/downloadAccessibility";
import { formatBytes } from "@/adafin/manhwa/downloads/selection";
import type { CardImage, CardModel } from "@/adafin/media/cardModel";
import {
  chapterLabel,
  episodePosition,
  mediaLabel,
  newBadgeLabel,
  spoken,
  timeLeft,
} from "@/adafin/media/format";
import type { HubJob, QueueRow, StorageUse, StoredTitle } from "./model";

export interface QueueRowText {
  /** Which unit: "S2 · E4 · The Undertow", "Chapters 54–57". */
  detail: string;
  /** How far: "1.3 of 2.1 GB", "12 of 61 pages", "Waiting for Wi-Fi". */
  meta: string;
  metaTone: "normal" | "waiting" | "danger";
  status: DownloadStatus;
  progress: number;
  /** What a tap on the control does, for VoiceOver. */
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
    // A range only when nothing is missing in it: a row can skip a chapter
    // that is read, downloaded or in another state.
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

const bytesLine = (t: TFunction, job: HubJob): string | undefined => {
  if (!job.bytes || job.bytes.done <= 0) return undefined;
  return job.bytes.total
    ? t("adafin.hub.bytes_progress", {
        done: formatBytes(job.bytes.done),
        total: formatBytes(job.bytes.total),
      })
    : formatBytes(job.bytes.done);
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
    case "downloading":
      return {
        ...base,
        meta:
          (lead.pages
            ? t("adafin.downloads.page_progress", lead.pages)
            : bytesLine(t, lead)) ?? t("adafin.downloads.status.downloading"),
        metaTone: "normal",
        hint: t("adafin.hub.hint_pause"),
      };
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
export const titleSubtitle = (t: TFunction, title: StoredTitle): string => {
  const size = formatBytes(title.bytes);
  switch (title.kind) {
    case "show":
      return t("adafin.hub.episodes_size", { count: title.units, size });
    case "manhwa":
      return t("adafin.hub.chapters_size", { count: title.units, size });
    case "movie":
      return t("adafin.hub.movie_size", { size });
    default:
      return size;
  }
};

export interface TitleImages {
  /** The poster the title's engine kept on the device, or the server's. */
  poster?: Pick<CardImage, "uri" | "headers" | "blurhash">;
}

/** A downloaded title as a poster card for Ready offline. */
export const titleCard = (
  t: TFunction,
  title: StoredTitle,
  images: TitleImages,
): CardModel => {
  const media =
    title.kind === "manhwa"
      ? "manhwa"
      : title.kind === "show"
        ? "show"
        : "movie";
  const subtitle = titleSubtitle(t, title);
  const newLabel = newBadgeLabel(t, title.newCount);
  const image = (aspect: number): CardImage => ({
    ...images.poster,
    aspect,
    fit: aspect < 1 ? "fill" : "inset",
  });
  return {
    id: title.key,
    kind: media === "manhwa" ? "manhwa" : media === "show" ? "series" : "movie",
    mediaKind: media,
    mediaLabel: mediaLabel(t, media),
    title: title.title,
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
      title.title,
      mediaLabel(t, media),
      subtitle,
      newLabel,
      title.finished &&
        t(media === "manhwa" ? "adafin.media.read" : "adafin.media.watched"),
    ),
  };
};

/** The storage summary's lines and VoiceOver sentence. */
export const storageText = (
  t: TFunction,
  storage: StorageUse,
  withChapters: boolean,
) => {
  const used = formatBytes(storage.usedBytes);
  const video = formatBytes(storage.videoBytes);
  const chapters = formatBytes(storage.chapterBytes);
  const free = formatBytes(storage.freeBytes);
  return {
    used,
    lines: [
      withChapters || storage.chapterBytes > 0
        ? t("adafin.hub.storage_split", { video, chapters })
        : t("adafin.hub.storage_video", { video }),
      t("adafin.downloads.space_free", { size: free }),
    ],
    accessibilityLabel: t("adafin.hub.storage_spoken", {
      used,
      video,
      chapters,
      free,
    }),
  };
};

/** "2.4 MB/s" */
export const speedText = (t: TFunction, bytesPerSecond: number): string =>
  t("adafin.hub.speed", { size: speedSize(bytesPerSecond) });

/**
 * A speed's size: one decimal under 10 of a unit ("2.4 MB"), where a change
 * of a few tenths is what the eye follows; whole above ("512 KB", "24 MB").
 */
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

/**
 * A running job's second line: "2.4 MB/s · 6 min left", or the speed alone
 * when the total is unknown (a transcode with no estimate).
 */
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
