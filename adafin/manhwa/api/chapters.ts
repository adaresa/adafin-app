/**
 * A series' chapters from the reading service's book list (app-v1-spec §2.4):
 * `GET <komga>/series/{id}/books?deleted=false&size=500&sort=metadata.numberSort,asc&page=n`,
 * paged until `last`, as the web hub's `komgaPages` does.
 */
import { MANHWA_CHAPTER_PAGE_SIZE } from "@/adafin/constants";

export interface Chapter {
  id: string;
  /** The chapter number as the server spells it ("53", "53.5"). */
  number: string;
  numberSort: number;
  pagesCount: number;
  /** Komga's file hash, for spotting a swapped edition later (M4). */
  fileHash?: string;
  /** When the chapter was added to the server (Komga's `created`), ISO. */
  addedAt?: string;
  progress?: {
    page: number;
    completed: boolean;
    readDate?: string;
  };
}

export type ChapterStatus = "read" | "in_progress" | "new" | "unread";

interface Page {
  content: unknown[];
  last: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const chaptersPageUrl = (
  komgaUrl: string,
  seriesId: string,
  page: number,
): string =>
  `${komgaUrl}/series/${encodeURIComponent(seriesId)}/books?deleted=false` +
  `&size=${MANHWA_CHAPTER_PAGE_SIZE}&sort=metadata.numberSort,asc&page=${page}`;

const parsePage = (body: unknown): Page => {
  if (!isRecord(body) || !Array.isArray(body.content)) {
    // Not a page at all: stop rather than loop.
    return { content: [], last: true };
  }
  return { content: body.content, last: body.last !== false };
};

export const parseChapter = (
  value: unknown,
  seriesId: string,
): Chapter | undefined => {
  if (!isRecord(value) || typeof value.id !== "string") return;
  if (value.deleted === true) return;
  if (typeof value.seriesId === "string" && value.seriesId !== seriesId) return;
  const metadata = isRecord(value.metadata) ? value.metadata : {};
  const media = isRecord(value.media) ? value.media : {};
  const progress = isRecord(value.readProgress) ? value.readProgress : null;
  const number =
    metadata.number !== undefined && metadata.number !== null
      ? String(metadata.number)
      : String(value.number ?? "");
  const numberSort =
    typeof metadata.numberSort === "number"
      ? metadata.numberSort
      : typeof value.number === "number"
        ? value.number
        : 0;
  return {
    id: value.id,
    number,
    numberSort,
    pagesCount:
      typeof media.pagesCount === "number" ? Math.max(0, media.pagesCount) : 0,
    ...(typeof value.fileHash === "string" && value.fileHash
      ? { fileHash: value.fileHash }
      : {}),
    ...(typeof value.created === "string" &&
    !Number.isNaN(Date.parse(value.created))
      ? { addedAt: value.created }
      : {}),
    ...(progress
      ? {
          progress: {
            page: typeof progress.page === "number" ? progress.page : 0,
            completed: progress.completed === true,
            ...(typeof progress.readDate === "string"
              ? { readDate: progress.readDate }
              : {}),
          },
        }
      : {}),
  };
};

/** Every chapter of a series, in reading order. */
export const fetchChapters = async (
  getJson: (url: string) => Promise<unknown>,
  komgaUrl: string,
  seriesId: string,
): Promise<Chapter[]> => {
  const chapters: Chapter[] = [];
  for (let page = 0; ; page++) {
    const { content, last } = parsePage(
      await getJson(chaptersPageUrl(komgaUrl, seriesId, page)),
    );
    for (const entry of content) {
      const chapter = parseChapter(entry, seriesId);
      if (chapter) chapters.push(chapter);
    }
    if (last || content.length === 0) break;
  }
  return chapters.sort((a, b) => a.numberSort - b.numberSort);
};

/**
 * A chapter's status, with the web hub's precedence: read, then new (its
 * number is in the series' `new` list), then in progress, then unread.
 */
export const chapterStatus = (
  chapter: Chapter,
  newChapters: readonly string[],
): ChapterStatus => {
  if (chapter.progress?.completed) return "read";
  if (newChapters.includes(chapter.number)) return "new";
  if (chapter.progress) return "in_progress";
  return "unread";
};

/** The device-only chapter search: matches "Chapter N" or just "N". */
export const filterChapters = (
  chapters: Chapter[],
  query: string,
): Chapter[] => {
  const needle = query
    .trim()
    .toLocaleLowerCase()
    .replace(/^chapter\s*/, "");
  if (!needle) return chapters;
  return chapters.filter((chapter) =>
    chapter.number.toLocaleLowerCase().includes(needle),
  );
};
