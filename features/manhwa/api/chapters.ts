/**
 * A series' chapters, as the source reads them (`source/api2.ts`), and what
 * the app derives from them.
 */

export interface Chapter {
  id: string;
  /** The chapter number as the server spells it ("53", "53.5"). */
  number: string;
  numberSort: number;
  pagesCount: number;
  /**
   * The chapter's version, which its tile URLs carry; it changes when the
   * chapter's file is replaced.
   */
  version?: string;
  /** When the chapter was added to the server, ISO. */
  addedAt?: string;
  progress?: {
    page: number;
    completed: boolean;
    readDate?: string;
  };
}

export type ChapterStatus = "read" | "in_progress" | "new" | "unread";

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
