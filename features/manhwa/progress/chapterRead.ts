import type { Chapter } from "@/features/manhwa/api/chapters";
import { queuedProgress } from "./progressSync";

/**
 * The chapter with the read still waiting for the server, if any. A finished
 * chapter being read again stays finished, as on the server.
 */
export const withQueuedRead = (chapter: Chapter): Chapter => {
  const queued = queuedProgress(chapter.id);
  if (!queued) return chapter;
  return {
    ...chapter,
    progress: {
      page: queued.position,
      completed:
        chapter.progress?.completed === true ||
        queued.position >= queued.pagesCount,
      readDate: queued.modified,
    },
  };
};

export const isRead = (chapter: Chapter): boolean =>
  withQueuedRead(chapter).progress?.completed === true;
