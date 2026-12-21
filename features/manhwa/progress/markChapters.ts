// Marks set by hand from the chapter list, not by reading.
import type { QueryClient } from "@tanstack/react-query";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaSessionAtom,
  manhwaSourceAtom,
} from "@/features/manhwa/session/state";
import { store } from "@/utils/store";
import { knownPlaces } from "./places";
import type { ProgressScope } from "./progressQueue";
import { flushProgress, progressQueue, recordProgress } from "./progressSync";
import { forgetStripPlace } from "./stripPlaces";

interface Target {
  queryClient: QueryClient;
  scope: ProgressScope;
  seriesId: string;
}

const updateList = (
  { queryClient, scope, seriesId }: Target,
  change: (chapter: Chapter) => Chapter,
) => {
  const key = manhwaQueryKeys.chapters(scope.serverKey, scope.userId, seriesId);
  // Keeps the list's own time: it is no newer than the server's answer.
  queryClient.setQueryData<Chapter[]>(key, (list) => list?.map(change), {
    updatedAt: queryClient.getQueryState(key)?.dataUpdatedAt,
  });
};

const refreshLibrary = ({ queryClient, scope }: Target) =>
  queryClient.invalidateQueries({
    queryKey: manhwaQueryKeys.library(scope.serverKey, scope.userId),
  });

/**
 * Through the progress queue, as a finished read, so it also works offline.
 * `chapters` in reading order: each is a moment later than the one before, so
 * the series resumes after the last.
 */
export const markChaptersRead = async (
  target: Target,
  chapters: readonly Chapter[],
): Promise<void> => {
  const last = chapters.at(-1);
  if (!last) return;
  const now = Date.now();
  const readDates = new Map(
    chapters.map((chapter, index) => [
      chapter.id,
      new Date(now - (chapters.length - 1 - index)).toISOString(),
    ]),
  );
  updateList(target, (chapter) => {
    const readDate = readDates.get(chapter.id);
    return readDate
      ? { ...chapter, progress: { page: 1, completed: true, readDate } }
      : chapter;
  });
  // A chapter whose pages the server could not count still has an end.
  const pagesOf = (chapter: Chapter) => Math.max(1, chapter.pagesCount);
  knownPlaces.remember({
    ...target.scope,
    seriesId: target.seriesId,
    bookId: last.id,
    number: last.number,
    page: pagesOf(last),
    pages: pagesOf(last),
    at: now,
  });
  for (const chapter of chapters) {
    forgetStripPlace(target.scope, chapter.id);
    recordProgress({
      ...target.scope,
      bookId: chapter.id,
      seriesId: target.seriesId,
      position: pagesOf(chapter),
      pagesCount: pagesOf(chapter),
      modified: readDates.get(chapter.id) ?? new Date(now).toISOString(),
    });
  }
  await flushProgress();
  await refreshLibrary(target);
};

/** Needs the server; rejects without it, and nothing changes. */
export const markChapterUnread = async (
  target: Target,
  bookId: string,
): Promise<void> => {
  const session = store.get(manhwaSessionAtom);
  const source = store.get(manhwaSourceAtom);
  if (!session || !source) throw new Error("No reading session");
  // A read on its way would mark the chapter again after this.
  await flushProgress();
  await source.markUnread(session, bookId);
  progressQueue.drop(target.scope, bookId);
  knownPlaces.forget(target.scope, bookId);
  forgetStripPlace(target.scope, bookId);
  updateList(target, (chapter) => {
    if (chapter.id !== bookId) return chapter;
    const { progress: _, ...unread } = chapter;
    return unread;
  });
  await refreshLibrary(target);
};
