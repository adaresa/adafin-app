import NetInfo from "@react-native-community/netinfo";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MANHWA_READER_TOGGLE_BAND } from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import { useTideHaptic } from "@/design/haptics";
import { ChapterDownloadControl } from "@/features/detail/manhwa/ChapterRow";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { type SeriesRef } from "@/features/manhwa/downloads/downloads";
import type { NextChapter } from "@/features/manhwa/progress/knownPlaces";
import { queuedProgress } from "@/features/manhwa/progress/progressSync";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import type { ManhwaSource } from "@/features/manhwa/source/types";
import type { ManhwaCardOptions } from "@/utils/media/fromManhwa";
import { onAppForeground } from "@/utils/onAppForeground";
import { ChaptersSheet } from "./ChaptersSheet";
import { type ChapterSource, chapterEnd } from "./chapterEnd";
import { EndOfChapter } from "./EndOfChapter";
import { PageView } from "./PageView";
import { PageLoader } from "./pageLoader";
import {
  nearChapterEnd,
  pageAtPosition,
  pageHeight,
  pageWindow,
  positionOfPage,
  type ReaderPage,
  readingPosition,
  resumePage,
  sourcePageCount,
} from "./pages";
import { pageToDiskCache } from "./prefetch";
import type { ChapterFailure, PageFailure } from "./probe";
import { chapterPagesQuery } from "./queries";
import { ReaderChrome } from "./ReaderChrome";
import { useReaderProgress } from "./useReaderProgress";

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tide.reader },
});

/** Below the end card: room to scroll it clear of the bottom bar. */
const END_BOTTOM_ROOM = 140;

/** What the Chapters sheet needs; absent while there is no chapter list. */
export interface ChaptersSheetSource {
  chapters: readonly Chapter[];
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
}

export type { ChapterFailure } from "./probe";

/**
 * Retries failed pages when the app returns, the network comes back or the
 * session is renewed.
 */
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

interface StripProps {
  /** Null offline: only downloaded pages can be drawn. */
  session: ManhwaTransport | null;
  /** Where the images come from; undefined offline. */
  manhwaSource: ManhwaSource | undefined;
  /** A page's downloaded file, when it has one. */
  localUriOf?: (page: ReaderPage) => string | undefined;
  onDownload?: () => void;
  /** Where `previous` and `next` come from: the server, or the downloads. */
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
  /** The next chapter in the server's list, kept with the reading place. */
  nextChapter?: NextChapter;
  generation: number;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onChapterFailure: (failure: ChapterFailure) => void;
}

/** The long strip of one chapter, with its bars. */
export const ReaderStrip: React.FC<StripProps> = ({
  session,
  manhwaSource,
  localUriOf,
  onDownload,
  source,
  isDownloaded,
  chaptersSheet,
  scope,
  bookId,
  seriesId,
  pages,
  chapter,
  routePage,
  title,
  seriesTitle,
  previous,
  next,
  nextChapter,
  generation,
  onBack,
  onOpenChapter,
  onChapterFailure,
}) => {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const listRef = useRef<FlashListRef<ReaderPage>>(null);
  const count = pages.length;
  /** Source pages: the slider, the labels and progress count these. */
  const pageCount = sourcePageCount(pages);
  const retryEpoch = useRetryEpoch(generation);

  // A strip position: the first image of the page the chapter resumes at.
  const [openedAt] = useState(() => {
    const local = queuedProgress(bookId);
    const page = resumePage({
      local: local
        ? { position: local.position, modified: local.modified }
        : undefined,
      // The library's resume target stands in for a chapter list that did
      // not load; it has no date, so any local read beats it.
      server:
        chapter?.progress ??
        (routePage ? { page: routePage, completed: false } : undefined),
      pagesCount: pageCount,
    });
    return Math.max(1, positionOfPage(pages, page));
  });
  const [position, setPosition] = useState(openedAt);
  const positionRef = useRef(openedAt);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [chaptersOpen, setChaptersOpen] = useState(false);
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
  // Backgrounding drops the fetches still waiting; the epoch restarts them.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") loader.cancelWaiting();
    });
    return () => subscription.remove();
  }, [loader]);

  // One behind and three ahead, the current page first.
  // Downloaded pages are on disk already.
  useEffect(() => {
    if (!session) return;
    for (const page of pageWindow(position, count)) {
      const entry = pages[page - 1];
      if (!entry || localUriOf?.(entry)) continue;
      void loader.load(urlOf(entry), "normal");
    }
  }, [position, count, loader, urlOf, retryEpoch, session, pages, localUriOf]);

  // Finishing a chapter plays Tide's "done", once, and not for a chapter
  // that opened at its last page.
  const doneHaptic = useTideHaptic("done");
  const finishedRef = useRef(openedAt >= count);
  useEffect(() => {
    if (count === 0 || position < count || finishedRef.current) return;
    finishedRef.current = true;
    doneHaptic();
  }, [position, count, doneHaptic]);

  // Near the end, warm up the next chapter's page list and first page,
  // unless the connection is metered.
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
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const list = listRef.current;
      if (!list) return;
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      const reached = readingPosition(
        (index) => list.getLayout(index),
        count,
        contentOffset.y,
        layoutMeasurement.height,
      );
      if (reached < 1 || reached === positionRef.current) return;
      positionRef.current = reached;
      setPosition(reached);
      onPosition(reached);
    },
    [count, onPosition],
  );

  const onTap = useCallback(
    (pageY: number) => {
      const band = (windowHeight * MANHWA_READER_TOGGLE_BAND) / 2;
      const middle = windowHeight / 2;
      if (pageY >= middle - band && pageY <= middle + band) {
        setChromeVisible((visible) => !visible);
      }
    },
    [windowHeight],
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
  const extraData = useMemo(
    () => ({ measured, retryEpoch, windowWidth }),
    [measured, retryEpoch, windowWidth],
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

  // The slider's jump is the user's move, as a scroll is: progress arms,
  // and the page counts once it has settled like any other. The slider
  // counts source pages; the strip goes to the page's first image.
  const seek = useCallback(
    (page: number) => {
      const target = positionOfPage(pages, page);
      if (target < 1) return;
      onUserScroll();
      positionRef.current = target;
      setPosition(target);
      onPosition(target);
      listRef.current?.scrollToIndex({ index: target - 1, animated: false });
    },
    [pages, onUserScroll, onPosition],
  );
  const shownPage = pageAtPosition(pages, position);

  const openFromSheet = (target: Chapter) => {
    setChaptersOpen(false);
    if (target.id !== bookId) leaveTo(target);
  };

  const footer = (
    <EndOfChapter
      end={chapterEnd({ chapter, next, source, isDownloaded })}
      number={chapter?.number}
      seriesTitle={seriesTitle}
      bottomInset={insets.bottom + END_BOTTOM_ROOM}
      onNext={(target) => leaveTo(target)}
      onBack={() => leaveTo(undefined)}
    />
  );

  return (
    <View style={styles.root}>
      <FlashList
        ref={listRef}
        data={pages}
        keyExtractor={(page) => String(page.number)}
        initialScrollIndex={openedAt > 1 ? openedAt - 1 : undefined}
        // About one screen beyond the viewport is mounted (and decoded);
        // the pages ahead of that sit in the disk cache.
        drawDistance={windowHeight}
        extraData={extraData}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          onUserScroll();
          setChromeVisible(false);
        }}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={footer}
        renderItem={({ item }) => {
          const uri = urlOf(item);
          return (
            // Keyed by page: a recycled cell must not keep another page's
            // retry state.
            <PageView
              key={item.number}
              page={item}
              count={pageCount}
              uri={uri}
              localUri={localUriOf?.(item)}
              width={windowWidth}
              height={pageHeight(item, windowWidth, measured[item.number])}
              viewportHeight={windowHeight}
              loader={loader}
              imageHeaders={imageHeaders}
              probe={probe}
              retryEpoch={retryEpoch}
              onChapterFailure={onChapterFailure}
              onMeasured={onMeasured}
              onTap={onTap}
            />
          );
        }}
      />
      <ReaderChrome
        visible={chromeVisible}
        title={title}
        subtitle={seriesTitle}
        position={shownPage}
        count={pageCount}
        onBack={() => leaveTo(undefined)}
        previous={
          previous
            ? { number: previous.number, onPress: () => leaveTo(previous) }
            : undefined
        }
        next={
          next
            ? { number: next.number, onPress: () => leaveTo(next) }
            : undefined
        }
        onChapters={
          chaptersSheet && chapter ? () => setChaptersOpen(true) : undefined
        }
        onSeek={seek}
        download={
          onDownload ? (
            <ChapterDownloadControl bookId={bookId} onPress={onDownload} />
          ) : undefined
        }
      />
      {chaptersSheet && chapter ? (
        <ChaptersSheet
          open={chaptersOpen}
          onClose={() => setChaptersOpen(false)}
          chapters={chaptersSheet.chapters}
          currentId={bookId}
          position={shownPage}
          count={pageCount}
          series={chaptersSheet.series}
          seriesRef={chaptersSheet.seriesRef}
          cardOptions={chaptersSheet.cardOptions}
          onOpen={openFromSheet}
          onMenu={chaptersSheet.onMenu}
        />
      ) : null}
    </View>
  );
};
