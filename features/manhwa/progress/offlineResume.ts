// Where a downloaded series resumes offline, where it has no library entry:
// from the newest place the device kept or the server progress its chapters
// carried when last seen online.
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KnownPlace } from "./knownPlaces";

interface Read {
  bookId: string;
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

/** Newest first. */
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
 * A finished chapter moves on to the next downloaded one, or stays finished
 * when there is none; a read in progress of a chapter not on the device is
 * skipped, since it cannot be opened offline.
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
