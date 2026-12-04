export interface Chapter {
  id: string;
  /** As the server spells it ("53", "53.5"). */
  number: string;
  numberSort: number;
  pagesCount: number;
  /** Changes when the chapter's file is replaced; its tile URLs carry it. */
  version?: string;
  addedAt?: string;
  progress?: {
    page: number;
    completed: boolean;
    readDate?: string;
  };
}

export type ChapterStatus = "read" | "in_progress" | "new" | "unread";

/** The web hub's precedence: read, new, in progress, unread. */
export const chapterStatus = (
  chapter: Chapter,
  newChapters: readonly string[],
): ChapterStatus => {
  if (chapter.progress?.completed) return "read";
  if (newChapters.includes(chapter.number)) return "new";
  if (chapter.progress) return "in_progress";
  return "unread";
};

/** Matches "Chapter N" or just "N". */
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
