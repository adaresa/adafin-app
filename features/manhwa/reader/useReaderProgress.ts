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
import {
  forgetStripPlace,
  rememberStripPlace,
} from "@/features/manhwa/progress/stripPlaces";
import { type ReaderPage, recordedPage, sourcePageCount } from "./pages";

interface Options {
  scope: ProgressScope;
  bookId: string;
  seriesId: string;
  pages: readonly ReaderPage[];
  /** The strip position (1-based image) the chapter opened at. */
  openedAt: number;
  chapterNumber?: string;
  /** Kept with the place so Continue moves on from a finished chapter. */
  nextChapter?: NextChapter;
}

/**
 * The read put in the list as the server keeps it: the last page completes, and
 * reading a finished chapter again leaves it finished.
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
            completed:
              chapter.progress?.completed === true ||
              read.page >= read.pagesCount,
            readDate: read.readDate,
          },
        }
      : chapter,
  );
};

/**
 * Records the source page once a position has held for
 * MANHWA_PROGRESS_SETTLE_MS, and at once on close, chapter change or
 * background. Nothing is written until the list reached the page it opened at
 * or the user scrolled: a failed scroll to the saved page would report page 1.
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
    finished: false,
    current: openedAt,
    recorded: openedAt,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  const values = { scope, bookId, seriesId, pages, chapterNumber, nextChapter };
  const latest = useRef(values);
  latest.current = values;

  const commit = useCallback(() => {
    const s = state.current;
    if (s.timer) clearTimeout(s.timer);
    s.timer = undefined;
    // Scrolling back from the end must not put Continue back on this chapter.
    if (!s.armed || s.finished || s.current === s.recorded) return;
    const { scope, bookId, seriesId, pages, chapterNumber, nextChapter } =
      latest.current;
    if (!pages[s.current - 1] || !scope.serverKey || !scope.userId) return;
    const read = recordedPage(pages, s.current);
    const pagesCount = sourcePageCount(pages);
    const before = s.recorded;
    s.recorded = s.current;
    const now = Date.now();
    const modified = new Date(now).toISOString();
    if (s.current >= pages.length) forgetStripPlace(scope, bookId);
    else rememberStripPlace(scope, bookId, pages, s.current, modified);
    // Another tile of the page last recorded: the place has not moved.
    if (read < 1 || recordedPage(pages, before) === read) return;
    s.wrote = true;
    s.finished = read >= pagesCount;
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
      // One library refresh per chapter read, after its last write is answered.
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
