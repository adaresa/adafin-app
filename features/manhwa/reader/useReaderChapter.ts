// What reading a chapter does whatever draws its strip: where it opens, the
// pages it loads ahead, the place it records.
import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { SeriesRef } from "@/features/manhwa/downloads/downloads";
import type { NextChapter } from "@/features/manhwa/progress/knownPlaces";
import { lastPlaceIn } from "@/features/manhwa/progress/places";
import { stripPlaceIn } from "@/features/manhwa/progress/stripPlaces";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import type { ManhwaSource } from "@/features/manhwa/source/types";
import type { ManhwaCardOptions } from "@/utils/media/fromManhwa";
import { onAppForeground } from "@/utils/onAppForeground";
import type { ChapterSource } from "./chapterEnd";
import { pageToDiskCache } from "./pageCache";
import { PageLoader } from "./pageLoader";
import {
  nearChapterEnd,
  openingPosition,
  pageAtPosition,
  pageWindow,
  positionOfPage,
  type ReaderPage,
  sourcePageCount,
} from "./pages";
import type { ChapterFailure, PageFailure } from "./probe";
import { chapterPagesQuery } from "./queries";
import { useReaderProgress } from "./useReaderProgress";

export interface ChaptersSheetSource {
  chapters: readonly Chapter[];
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
}

export interface ReaderStripProps {
  /** Null offline: only downloaded pages can be drawn. */
  session: ManhwaTransport | null;
  manhwaSource: ManhwaSource | undefined;
  localUriOf?: (page: ReaderPage) => string | undefined;
  onDownload?: () => void;
  source: ChapterSource;
  isDownloaded: (bookId: string) => boolean;
  chaptersSheet?: ChaptersSheetSource;
  scope: { serverKey: string; userId: string };
  bookId: string;
  seriesId: string;
  pages: ReaderPage[];
  chapter?: Chapter;
  routePage?: number;
  title: string;
  seriesTitle?: string;
  previous?: Chapter;
  next?: Chapter;
  nextChapter?: NextChapter;
  generation: number;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onChapterFailure: (failure: ChapterFailure) => void;
}

/** Bumped on foreground, reconnect and a renewed session. */
const useRetryEpoch = (generation: number) => {
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const bump = () => setEpoch((value) => value + 1);
    const stopForeground = onAppForeground(bump);
    let connected: boolean | null = null;
    const stopNetInfo = NetInfo.addEventListener((state) => {
      const now = state.isConnected === true;
      if (connected === false && now) bump();
      connected = now;
    });
    return () => {
      stopForeground();
      stopNetInfo();
    };
  }, []);
  return epoch + generation;
};

export const useReaderChapter = ({
  session,
  manhwaSource,
  localUriOf,
  scope,
  bookId,
  seriesId,
  pages,
  chapter,
  routePage,
  next,
  nextChapter,
  generation,
  onBack,
  onOpenChapter,
}: ReaderStripProps) => {
  const queryClient = useQueryClient();
  const count = pages.length;
  /** Source pages: the slider, the labels and progress count these. */
  const pageCount = sourcePageCount(pages);
  const retryEpoch = useRetryEpoch(generation);

  const [openedAt] = useState(() =>
    openingPosition({
      pages,
      strip: stripPlaceIn(scope, bookId, pages),
      // The server keeps no page for a finished chapter read again.
      local: lastPlaceIn(scope, bookId),
      // The route's page has no date, so any local read beats it.
      server:
        chapter?.progress ??
        (routePage ? { page: routePage, completed: false } : undefined),
    }),
  );
  const [position, setPosition] = useState(openedAt);
  const positionRef = useRef(openedAt);
  const [measured, setMeasured] = useState<Record<number, number>>({});

  const progress = useReaderProgress({
    scope,
    bookId,
    seriesId,
    pages,
    openedAt,
    chapterNumber: chapter?.number,
    nextChapter,
  });

  const urlOf = useCallback(
    (page: ReaderPage) => manhwaSource?.pageUrl(bookId, page) ?? "",
    [manhwaSource, bookId],
  );

  const loader = useMemo(
    () => new PageLoader(manhwaLimiter, pageToDiskCache(session)),
    [session],
  );
  useEffect(() => () => loader.close(), [loader]);
  // The retry epoch restarts what backgrounding dropped.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") loader.cancelWaiting();
    });
    return () => subscription.remove();
  }, [loader]);

  useEffect(() => {
    if (!session) return;
    for (const page of pageWindow(position, count)) {
      const entry = pages[page - 1];
      if (!entry || localUriOf?.(entry)) continue;
      void loader.load(urlOf(entry), "normal");
    }
  }, [position, count, loader, urlOf, retryEpoch, session, pages, localUriOf]);

  const nearEnd = nearChapterEnd(position, count);
  const nextId = next?.id;
  useEffect(() => {
    if (!nearEnd || !nextId || !session || !manhwaSource) return;
    let cancelled = false;
    void (async () => {
      const network = await NetInfo.fetch();
      const details = network.details as {
        isConnectionExpensive?: boolean;
      } | null;
      if (cancelled || details?.isConnectionExpensive) return;
      const nextPages = await queryClient
        .fetchQuery(
          chapterPagesQuery(
            {
              session,
              source: manhwaSource,
              server: scope.serverKey,
              userId: scope.userId,
            },
            nextId,
          ),
        )
        .catch(() => undefined);
      const first = nextPages?.[0];
      if (!cancelled && first) {
        void loader.load(manhwaSource.pageUrl(nextId, first), "normal");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    nearEnd,
    nextId,
    queryClient,
    session,
    manhwaSource,
    scope.serverKey,
    scope.userId,
    loader,
  ]);

  const { onPosition, onUserScroll, commit } = progress;
  /** The strip shows `reached` now; 0 while that isn't known. */
  const moveTo = useCallback(
    (reached: number) => {
      if (reached < 1 || reached === positionRef.current) return;
      positionRef.current = reached;
      setPosition(reached);
      onPosition(reached);
    },
    [onPosition],
  );

  const onMeasured = useCallback((page: number, ratio: number) => {
    setMeasured((current) =>
      current[page] === ratio ? current : { ...current, [page]: ratio },
    );
  }, []);

  const imageHeaders = useCallback(
    (url: string) => session?.imageHeaders(url),
    [session],
  );
  const probe = useCallback(
    (url: string): Promise<PageFailure> =>
      session && manhwaSource
        ? manhwaSource.probe(session, url)
        : Promise.resolve({ kind: "session" }),
    [session, manhwaSource],
  );

  const leaveTo = (chapterToOpen: Chapter | undefined) => {
    commit();
    if (chapterToOpen) onOpenChapter(chapterToOpen);
    else onBack();
  };

  /**
   * The strip position of `page`, for the list to show. A jump is the user's
   * move, as a scroll is: progress arms.
   */
  const seek = useCallback(
    (page: number) => {
      const target = positionOfPage(pages, page);
      if (target < 1) return undefined;
      onUserScroll();
      positionRef.current = target;
      setPosition(target);
      onPosition(target);
      return target;
    },
    [pages, onUserScroll, onPosition],
  );

  return {
    count,
    pageCount,
    openedAt,
    position,
    shownPage: pageAtPosition(pages, position),
    moveTo,
    seek,
    onUserScroll,
    leaveTo,
    loader,
    urlOf,
    imageHeaders,
    probe,
    retryEpoch,
    measured,
    onMeasured,
  };
};
