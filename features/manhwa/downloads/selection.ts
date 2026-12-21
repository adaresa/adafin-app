import type { Chapter } from "@/features/manhwa/api/chapters";
import type { DownloadRecord } from "./downloadIndex";

/** `afterBookId` is the reader's "next N". */
export const unreadChapters = (
  chapters: readonly Chapter[],
  isRead: (chapter: Chapter) => boolean,
  { afterBookId, limit }: { afterBookId?: string; limit?: number } = {},
): Chapter[] => {
  const start = afterBookId
    ? chapters.findIndex((chapter) => chapter.id === afterBookId) + 1
    : 0;
  const unread = chapters
    .slice(Math.max(0, start))
    .filter((chapter) => !isRead(chapter));
  return limit === undefined ? unread : unread.slice(0, limit);
};

/**
 * The next `limit` unread from the chapter Read opens, itself included: someone
 * who started at chapter 40 wants 40 on, not chapter 1. With none left there,
 * the first unread ones.
 */
export const nextUnread = (
  chapters: readonly Chapter[],
  isRead: (chapter: Chapter) => boolean,
  fromBookId: string | undefined,
  limit: number,
): Chapter[] => {
  const from = chapters.findIndex((chapter) => chapter.id === fromBookId);
  const ahead = unreadChapters(chapters.slice(Math.max(0, from)), isRead, {
    limit,
  });
  return ahead.length > 0 ? ahead : unreadChapters(chapters, isRead, { limit });
};

/** A failed or stale chapter counts as not yet downloaded. */
export const notYetDownloaded = (
  chapters: readonly Chapter[],
  recordOf: (bookId: string) => DownloadRecord | undefined,
): Chapter[] =>
  chapters.filter((chapter) => {
    const record = recordOf(chapter.id);
    if (!record) return true;
    if (record.job && record.job.state !== "failed") return false;
    return !(record.copy && !record.stale);
  });

const UNITS = ["KB", "MB", "GB", "TB"];

/** A size for people: "820 KB", "48 MB", "1.2 GB". */
export const formatBytes = (bytes: number): string => {
  let value = Math.max(0, bytes) / 1024;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit < 2 ? 0 : 1;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
};
