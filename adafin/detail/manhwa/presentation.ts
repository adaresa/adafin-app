/**
 * The detail template's words and states for a manhwa series (design brief
 * §4.3 and §4.4; mockup A "Manhwa detail"): the meta line, the primary
 * button, the progress and release lines, chapter order, and the download
 * control's state for a chapter and for the whole series. Pure, pinned by
 * tests; the series page only wires them.
 */
import type { TFunction } from "i18next";
import type { DownloadStatus as ControlStatus } from "@/adafin/design/components/DownloadControl";
import type { Chapter } from "@/adafin/manhwa/api/chapters";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import type {
  DownloadRecord,
  DownloadStatus,
} from "@/adafin/manhwa/downloads/downloadIndex";

const KNOWN_STATUSES = ["ongoing", "ended", "completed", "hiatus", "abandoned"];

/** The series' publication status in words; nothing for "unknown". */
export const publicationStatus = (
  t: TFunction,
  status: string,
): string | undefined => {
  const key = status.toLowerCase();
  if (!key || key === "unknown") return undefined;
  return KNOWN_STATUSES.includes(key)
    ? t(`adafin.manhwa.status.${key}`)
    : status.charAt(0) + status.slice(1).toLowerCase();
};

/** Mockup A: author · genre · status · chapters. */
export const manhwaMeta = (t: TFunction, series: LibrarySeries): string[] =>
  [
    series.author || undefined,
    series.genres[0],
    publicationStatus(t, series.status),
    series.chapters > 0
      ? t("adafin.detail.chapters_count", { count: series.chapters })
      : undefined,
  ].filter((part): part is string => Boolean(part));

export interface ManhwaPrimary {
  label: string;
  /** Where Read opens; no page lets the reader pick its own resume place. */
  target: { bookId: string; page?: number };
  /** "page 14 of 63" while resuming. */
  side?: string;
}

/**
 * Resume · Chapter 52 at the series' resume place, or Start reading at the
 * first chapter; undefined when there is nowhere to open.
 */
export const manhwaPrimary = (
  t: TFunction,
  series: LibrarySeries,
  firstChapter: Chapter | undefined,
): ManhwaPrimary | undefined => {
  const resume = series.resume;
  if (resume && series.lastReadAt) {
    return {
      label: t("adafin.manhwa.resume_chapter", { number: resume.number }),
      target: { bookId: resume.bookId, page: resume.page || undefined },
      side:
        resume.page > 0 && resume.pages > 0
          ? t("adafin.detail.page_of", {
              page: resume.page,
              pages: resume.pages,
            })
          : undefined,
    };
  }
  // The library's first unread chapter, never started.
  if (resume) {
    return {
      label: t("adafin.manhwa.start_reading"),
      target: { bookId: resume.bookId },
    };
  }
  if (firstChapter) {
    return {
      label: t("adafin.manhwa.start_reading"),
      target: { bookId: firstChapter.id },
    };
  }
  return undefined;
};

/** "51 of 53 chapters read", or what stands in for it, and its share. */
export const manhwaProgress = (
  t: TFunction,
  series: LibrarySeries,
  offline: boolean,
): { line?: string; fraction?: number } => {
  if (offline) {
    return {
      line: t("adafin.downloads.downloaded_count", { count: series.chapters }),
    };
  }
  if (series.progressUnavailable) {
    return { line: t("adafin.manhwa.progress_unavailable") };
  }
  if (series.chapters <= 0) return {};
  return {
    line: t("adafin.manhwa.chapters_read", {
      read: series.read,
      count: series.chapters,
    }),
    fraction: Math.min(1, series.read / series.chapters),
  };
};

/** "New · Chapter 53", "2 new · Chapters 53, 54". */
export const releaseLine = (
  t: TFunction,
  newChapters: readonly string[],
): string | undefined => {
  if (newChapters.length === 0) return undefined;
  return newChapters.length === 1
    ? t("adafin.manhwa.release_single", { number: newChapters[0] })
    : t("adafin.manhwa.release_multiple", {
        count: newChapters.length,
        numbers: newChapters.join(", "),
      });
};

export type ChapterOrder = "newest" | "oldest";

/** Chapters as the list shows them: newest first, or from chapter 1. */
export const orderChapters = (
  chapters: readonly Chapter[],
  order: ChapterOrder,
): Chapter[] => {
  const ascending = [...chapters].sort((a, b) => a.numberSort - b.numberSort);
  return order === "newest" ? ascending.reverse() : ascending;
};

export interface ControlState {
  status: ControlStatus;
  progress: number;
}

/**
 * A chapter's download as the one download control draws it (brief §4.5).
 * A queued chapter on a network it may not use waits for Wi-Fi; a newer
 * edition on the server is still a downloaded chapter (the row says
 * "Updated edition").
 */
export const chapterControl = (
  status: DownloadStatus,
  blocker: string | undefined,
  live: { done: number; total: number } | undefined,
): ControlState => {
  switch (status) {
    case "queued":
      return {
        status: blocker === "wifi_only" ? "waitingForWifi" : "queued",
        progress: 0,
      };
    case "downloading":
      return {
        status: "downloading",
        progress: live && live.total > 0 ? live.done / live.total : 0,
      };
    case "failed":
      return { status: "failed", progress: 0 };
    case "complete":
    case "stale":
      return { status: "done", progress: 1 };
    default:
      return { status: "none", progress: 0 };
  }
};

/**
 * The series' download as the actions row draws it: working while any of
 * its chapters is queued or downloading (filled by the share already on the
 * device), done once every chapter is, else the plain glyph.
 */
export const seriesControl = (
  records: readonly DownloadRecord[],
  seriesId: string,
  chapterCount: number,
  blocker: string | undefined,
): ControlState => {
  const own = records.filter((record) => record.seriesId === seriesId);
  const downloaded = own.filter((record) => record.copy).length;
  const running = own.filter(
    (record) =>
      record.job?.state === "queued" || record.job?.state === "downloading",
  );
  if (running.length > 0) {
    if (!running.some((record) => record.job?.state === "downloading")) {
      return {
        status: blocker === "wifi_only" ? "waitingForWifi" : "queued",
        progress: 0,
      };
    }
    const settled = own.filter((record) => record.copy && !record.job).length;
    return {
      status: "downloading",
      progress: settled / (settled + running.length),
    };
  }
  if (chapterCount > 0 && downloaded >= chapterCount) {
    return { status: "done", progress: 1 };
  }
  return { status: "none", progress: 0 };
};
