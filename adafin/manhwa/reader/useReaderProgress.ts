import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { MANHWA_PROGRESS_SETTLE_MS } from "@/adafin/constants";
import { manhwaQueryKeys } from "@/adafin/manhwa/api/queryKeys";
import type { NextChapter } from "@/adafin/manhwa/progress/knownPlaces";
import { knownPlaces } from "@/adafin/manhwa/progress/places";
import type { ProgressScope } from "@/adafin/manhwa/progress/progressQueue";
import {
  flushProgress,
  recordProgress,
} from "@/adafin/manhwa/progress/progressSync";
import type { ReaderPage } from "./pages";

interface Options {
  scope: ProgressScope;
  bookId: string;
  seriesId: string;
  pages: readonly ReaderPage[];
  /** The page the chapter opened at. */
  openedAt: number;
  /** The chapter's number, for the cards that show where the reader left. */
  chapterNumber?: string;
  /**
   * The chapter after this one in the server's list, kept with the place so
   * Continue moves on from a finished chapter without that list (M15).
   */
  nextChapter?: NextChapter;
}

/**
 * Turns the reader's position into progress writes (app-v1-spec §2.5):
 * a position is recorded once it has held for MANHWA_PROGRESS_SETTLE_MS, and
 * at once when the reader closes, the chapter changes or the app goes to the
 * background.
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
    s.recorded = s.current;
    const now = Date.now();
    // Kept after the queue sends it: the library can lag behind (M10).
    if (seriesId) {
      knownPlaces.remember({
        ...scope,
        seriesId,
        bookId,
        ...(chapterNumber ? { number: chapterNumber } : {}),
        ...(nextChapter ? { next: nextChapter } : {}),
        page: s.current,
        pages: pages.length,
        at: now,
      });
    }
    recordProgress({
      ...scope,
      bookId,
      seriesId,
      position: s.current,
      pagesCount: pages.length,
      modified: new Date(now).toISOString(),
      href: page.fileName,
      mediaType: page.mediaType,
    });
  }, []);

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
      // One refresh per chapter read, once its last write has been answered,
      // so the chapter list and Continue Reading show where the reader left.
      const { scope, seriesId } = latest.current;
      void flushProgress().finally(() => {
        void queryClient.invalidateQueries({
          queryKey: manhwaQueryKeys.chapters(
            scope.serverKey,
            scope.userId,
            seriesId,
          ),
        });
        void queryClient.invalidateQueries({
          queryKey: manhwaQueryKeys.library(scope.serverKey, scope.userId),
        });
      });
    };
  }, [commit, queryClient]);

  return { onPosition, onUserScroll, commit };
};
