/**
 * Where a series resumes offline (M14, the M12 leftover): the downloaded
 * series has no library entry, so it had no resume target and its page said
 * "Start reading" even mid-chapter. It now resumes from what the device
 * knows: the newest place the reader kept (`knownPlaces`, queued reads
 * included) and the server's progress each downloaded chapter carried when
 * it was last seen online. Pure, pinned by `offlineResume.test.ts`.
 */
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KnownPlace } from "./knownPlaces";

interface Read {
  bookId: string;
  /** Where the chapter sits in the series; undefined when unknown. */
  numberSort?: number;
  number?: string;
  page: number;
  pages: number;
  finished: boolean;
  at: number;
}

const time = (iso: string | undefined): number | undefined => {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const sortOf = (number: string | undefined): number | undefined => {
  if (!number) return undefined;
  const parsed = Number.parseFloat(number);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** Every dated read the device knows of for the series, newest first. */
const knownReads = (
  chapters: readonly Chapter[],
  place: KnownPlace | undefined,
): Read[] => {
  const reads: Read[] = [];
  for (const chapter of chapters) {
    const at = time(chapter.progress?.readDate);
    if (!chapter.progress || at === undefined) continue;
    reads.push({
      bookId: chapter.id,
      numberSort: chapter.numberSort,
      number: chapter.number,
      page: chapter.progress.page,
      pages: chapter.pagesCount,
      finished: chapter.progress.completed,
      at,
    });
  }
  if (place) {
    const downloaded = chapters.find((chapter) => chapter.id === place.bookId);
    reads.push({
      bookId: place.bookId,
      numberSort: downloaded?.numberSort ?? sortOf(place.number),
      number: downloaded?.number ?? place.number,
      page: place.page,
      pages: place.pages,
      finished: place.pages > 0 && place.page >= place.pages,
      // A tie goes to the device, as in the reader.
      at: place.at + 0.5,
    });
  }
  return reads.sort((a, b) => b.at - a.at);
};

/**
 * `series` (built from the downloads, so with no resume target) as the
 * device's newest read has it, among `chapters` (the downloaded ones):
 *
 * - a chapter in progress that is downloaded resumes at its page;
 * - a finished chapter (downloaded or since deleted after reading) moves on
 *   to the next downloaded chapter, at its own page if it was started;
 * - with nothing downloaded after a finished chapter, the target stays on it,
 *   finished (as `withNewestPlace` leaves a lagging library);
 * - a read in progress of a chapter that is not on the device is skipped for
 *   the next newest read, since it cannot be opened offline.
 *
 * No dated read at all leaves the series unchanged: Start reading.
 */
export const offlineResume = (
  series: LibrarySeries,
  chapters: readonly Chapter[],
  place: KnownPlace | undefined,
): LibrarySeries => {
  const ascending = [...chapters].sort((a, b) => a.numberSort - b.numberSort);
  const byId = new Map(ascending.map((chapter) => [chapter.id, chapter]));
  for (const read of knownReads(ascending, place)) {
    const lastReadAt = new Date(Math.floor(read.at)).toISOString();
    if (!read.finished) {
      if (!byId.has(read.bookId)) continue;
      return {
        ...series,
        lastReadAt,
        resume: {
          bookId: read.bookId,
          number: read.number ?? "",
          page: Math.max(1, Math.floor(read.page)),
          pages: read.pages,
        },
      };
    }
    const after = read.numberSort;
    const next =
      after === undefined
        ? undefined
        : ascending.find((chapter) => chapter.numberSort > after);
    if (next) {
      const started =
        next.progress && !next.progress.completed && next.progress.page > 0;
      return {
        ...series,
        lastReadAt,
        resume: {
          bookId: next.id,
          number: next.number,
          page: started ? (next.progress?.page ?? 1) : 1,
          pages: next.pagesCount,
        },
      };
    }
    if (byId.has(read.bookId)) {
      return {
        ...series,
        lastReadAt,
        resume: {
          bookId: read.bookId,
          number: read.number ?? "",
          page: read.pages,
          pages: read.pages,
        },
      };
    }
  }
  return series;
};
