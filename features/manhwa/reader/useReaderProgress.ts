import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { MANHWA_PROGRESS_SETTLE_MS } from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import type { NextChapter } from "@/features/manhwa/progress/knownPlaces";
import { knownPlaces } from "@/features/manhwa/progress/places";
import type { ProgressScope } from "@/features/manhwa/progress/progressQueue";
import {
  flushProgress,
  recordProgress,
} from "@/features/manhwa/progress/progressSync";
import { pageAtPosition, type ReaderPage, sourcePageCount } from "./pages";

interface Options {
  scope: ProgressScope;
  bookId: string;
  seriesId: string;
  /** The strip's images: api 1's pages, or api 2's tiles. */
  pages: readonly ReaderPage[];
  /** The strip position (1-based image) the chapter opened at. */
  openedAt: number;
  /** The chapter's number, for the cards that show where the reader left. */
  chapterNumber?: string;
  /**
   * The chapter after this one in the server's list, kept with the place so
   * Continue moves on from a finished chapter without that list.
   */
  nextChapter?: NextChapter;
}

/**
 * A chapter list with one chapter's read where the reader left it, as Komga
 * keeps it: the last page completes the chapter, any other page leaves it in
 * progress. The rest of the list, and the list itself when the chapter is not
 * in it, stay as they are.
 */
export const withReadProgress = (
  chapters: Chapter[] | undefined,
  read: { bookId: string; page: number; pagesCount: number; readDate: string },
): Chapter[] | undefined => {
  if (!chapters?.some((chapter) => chapter.id === read.bookId)) {
    return chapters;
  }
  return chapters.map((chapter) =>
    chapter.id === read.bookId
      ? {
          ...chapter,
          progress: {
            page: read.page,
            completed: read.page >= read.pagesCount,
            readDate: read.readDate,
          },
        }
      : chapter,
  );
};

/**
 * Turns the reader's position into progress writes: a position is recorded
 * once it has held for MANHWA_PROGRESS_SETTLE_MS, and at once when the reader
 * closes, the chapter changes or the app goes to the background. Positions
 * count the strip's images; what is recorded is the source page the image
 * shows, so a page cut into several tiles is one place.
 *
 * Each write also goes into the cached chapter list at once, so the series
 * page shows where the reader left without asking the server again. On close,
 * after the last write is answered, only the library is asked again, and only
 * when something was written. A write the server refuses refetches both
 * (`useProgressSync`).
 *
 * Nothing is written until the reader is known to be where it says: either
 * the list has reached the page it opened at, or the user has scrolled. A
 * list that failed to scroll to the saved page would otherwise report page 1
 * and overwrite the saved place. Opening and closing a chapter without moving
 * writes nothing, so a finished chapter opened at its start stays finished.
 */
export const useReaderProgress = ({
  scope,
  bookId,
  seriesId,
  pages,
  openedAt,
  chapterNumber,
  nextChapter,
}: Options) => {
  const queryClient = useQueryClient();
  const state = useRef({
    armed: false,
    wrote: false,
    current: openedAt,
    recorded: openedAt,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  const latest = useRef({
    scope,
    bookId,
    seriesId,
    pages,
    chapterNumber,
    nextChapter,
  });
  latest.current = {
    scope,
    bookId,
    seriesId,
    pages,
    chapterNumber,
    nextChapter,
  };

  const commit = useCallback(() => {
    const s = state.current;
    if (s.timer) clearTimeout(s.timer);
    s.timer = undefined;
    if (!s.armed || s.current === s.recorded) return;
    const { scope, bookId, seriesId, pages, chapterNumber, nextChapter } =
      latest.current;
    const page = pages[s.current - 1];
    if (!page || !scope.serverKey || !scope.userId) return;
    const read = pageAtPosition(pages, s.current);
    const pagesCount = sourcePageCount(pages);
    const before = s.recorded;
    s.recorded = s.current;
    // Another tile of the page last recorded: the place has not moved.
    if (pageAtPosition(pages, before) === read) return;
    s.wrote = true;
    const now = Date.now();
    const modified = new Date(now).toISOString();
    // Kept after the queue sends it: the library can lag behind.
    if (seriesId) {
      knownPlaces.remember({
        ...scope,
        seriesId,
        bookId,
        ...(chapterNumber ? { number: chapterNumber } : {}),
        ...(nextChapter ? { next: nextChapter } : {}),
        page: read,
        pages: pagesCount,
        at: now,
      });
    }
    recordProgress({
      ...scope,
      bookId,
      seriesId,
      position: read,
      pagesCount,
      modified,
      href: page.fileName,
      mediaType: page.mediaType,
    });
    const chaptersKey = manhwaQueryKeys.chapters(
      scope.serverKey,
      scope.userId,
      seriesId,
    );
    // Keeps the list's own time: it is no newer than the server's answer.
    queryClient.setQueryData<Chapter[]>(
      chaptersKey,
      (chapters) =>
        withReadProgress(chapters, {
          bookId,
          page: read,
          pagesCount,
          readDate: modified,
        }),
      { updatedAt: queryClient.getQueryState(chaptersKey)?.dataUpdatedAt },
    );
  }, [queryClient]);

  const onPosition = useCallback(
    (position: number) => {
      const s = state.current;
      s.current = position;
      if (position === openedAt) s.armed = true;
      if (!s.armed) return;
      if (s.timer) clearTimeout(s.timer);
      s.timer = setTimeout(commit, MANHWA_PROGRESS_SETTLE_MS);
    },
    [commit, openedAt],
  );

  /** The user scrolled: whatever the list reports from now on is real. */
  const onUserScroll = useCallback(() => {
    state.current.armed = true;
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") commit();
    });
    return () => {
      subscription.remove();
      commit();
      if (!state.current.wrote) return;
      // One library refresh per chapter read, once its last write has been
      // answered, so the series' read count and new chapters catch up. The
      // chapter list already holds the read.
      const { scope } = latest.current;
      void flushProgress().finally(() => {
        void queryClient.invalidateQueries({
          queryKey: manhwaQueryKeys.library(scope.serverKey, scope.userId),
        });
      });
    };
  }, [commit, queryClient]);

  return { onPosition, onUserScroll, commit };
};
