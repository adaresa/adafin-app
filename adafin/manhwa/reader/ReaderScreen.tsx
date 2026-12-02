import NetInfo from "@react-native-community/netinfo";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MANHWA_DOWNLOAD_NEXT_COUNT,
  MANHWA_READER_TOGGLE_BAND,
} from "@/adafin/constants";
import type { Chapter } from "@/adafin/manhwa/api/chapters";
import { expoChapterFiles } from "@/adafin/manhwa/downloads/chapterFiles";
import { offlineChapters } from "@/adafin/manhwa/downloads/downloadIndex";
import { downloadOwnerAtom } from "@/adafin/manhwa/downloads/downloads";
import {
  manifestPages,
  pageFileName,
} from "@/adafin/manhwa/downloads/manifest";
import { unreadChapters } from "@/adafin/manhwa/downloads/selection";
import { useDownloadActions } from "@/adafin/manhwa/downloads/useDownloadActions";
import {
  useDownloadRecord,
  useDownloadRecords,
} from "@/adafin/manhwa/downloads/useDownloads";
import { manhwaReaderHref } from "@/adafin/manhwa/library/navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "@/adafin/manhwa/library/queries";
import {
  AccessStateView,
  RequestErrorView,
  StateView,
} from "@/adafin/manhwa/library/StateView";
import { Neutral } from "@/adafin/manhwa/library/styles";
import { queuedProgress } from "@/adafin/manhwa/progress/progressSync";
import {
  ManhwaHttpError,
  type ManhwaSession,
} from "@/adafin/manhwa/session/ManhwaSession";
import { manhwaLimiter } from "@/adafin/manhwa/session/state";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { onAppForeground } from "@/utils/onAppForeground";
import { PageView } from "./PageView";
import { PageLoader } from "./pageLoader";
import {
  nearChapterEnd,
  pageHeight,
  pageUrl,
  pageWindow,
  type ReaderPage,
  readingPosition,
  resumePage,
} from "./pages";
import { type PageFailure, probePage } from "./probe";
import { chapterPagesQuery, useChapterPages } from "./queries";
import { ReaderChrome } from "./ReaderChrome";
import { useReaderProgress } from "./useReaderProgress";

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "black" },
  end: { alignItems: "center", paddingHorizontal: 24, paddingTop: 40 },
  endText: { color: Neutral.n400, fontSize: 14, marginBottom: 16 },
  endButton: { alignSelf: "stretch", maxWidth: 420, width: "100%" },
});

type ChapterFailure = "chapter_changed" | "no_access";

/**
 * Retries failed pages when the app returns, the network comes back or the
 * session is renewed (app-v1-spec §2.5).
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
  session: ManhwaSession | null;
  komgaUrl: string;
  /** A page's downloaded file, when it has one. */
  localUriOf?: (page: ReaderPage) => string | undefined;
  onDownload?: () => void;
  downloaded?: boolean;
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
  generation: number;
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onChapterFailure: (failure: ChapterFailure) => void;
}

/** The long strip of one chapter, with its bars. */
const ReaderStrip: React.FC<StripProps> = ({
  session,
  komgaUrl,
  localUriOf,
  onDownload,
  downloaded,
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
  generation,
  onBack,
  onOpenChapter,
  onChapterFailure,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const listRef = useRef<FlashListRef<ReaderPage>>(null);
  const count = pages.length;
  const retryEpoch = useRetryEpoch(generation);

  const [openedAt] = useState(() => {
    const local = queuedProgress(bookId);
    return resumePage({
      local: local
        ? { position: local.position, modified: local.modified }
        : undefined,
      // The library's resume target stands in for a chapter list that did
      // not load; it has no date, so any local read beats it.
      server:
        chapter?.progress ??
        (routePage ? { page: routePage, completed: false } : undefined),
      pagesCount: count,
    });
  });
  const [position, setPosition] = useState(openedAt);
  const positionRef = useRef(openedAt);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [measured, setMeasured] = useState<Record<number, number>>({});

  const progress = useReaderProgress({
    scope,
    bookId,
    seriesId,
    pages,
    openedAt,
    chapterNumber: chapter?.number,
  });

  const urlOf = useCallback(
    (page: number) => pageUrl(komgaUrl, bookId, page),
    [komgaUrl, bookId],
  );

  const loader = useMemo(
    () =>
      new PageLoader(manhwaLimiter, async (url) => {
        const headers = session?.imageHeaders(url);
        if (!headers) return false;
        // Disk only: a prefetched page is not decoded until it is drawn.
        return ExpoImage.prefetch(url, { cachePolicy: "disk", headers });
      }),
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

  // One behind and three ahead, the current page first (app-v1-spec §2.5).
  // Downloaded pages are on disk already.
  useEffect(() => {
    if (!session) return;
    for (const page of pageWindow(position, count)) {
      const entry = pages[page - 1];
      if (entry && localUriOf?.(entry)) continue;
      void loader.load(urlOf(page), "normal");
    }
  }, [position, count, loader, urlOf, retryEpoch, session, pages, localUriOf]);

  // Near the end, warm up the next chapter's page list and first page,
  // unless the connection is metered.
  const nearEnd = nearChapterEnd(position, count);
  const nextId = next?.id;
  useEffect(() => {
    if (!nearEnd || !nextId || !session) return;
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
              komgaUrl,
              server: scope.serverKey,
              userId: scope.userId,
            },
            nextId,
          ),
        )
        .catch(() => undefined);
      const first = nextPages?.[0];
      if (!cancelled && first) {
        void loader.load(pageUrl(komgaUrl, nextId, first.number), "normal");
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
    komgaUrl,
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
      session
        ? probePage((u, init) => session.request(u, init), url)
        : Promise.resolve({ kind: "session" }),
    [session],
  );

  const leaveTo = (chapterToOpen: Chapter | undefined) => {
    commit();
    if (chapterToOpen) onOpenChapter(chapterToOpen);
    else onBack();
  };

  const footer = (
    <View style={[styles.end, { paddingBottom: insets.bottom + 80 }]}>
      {chapter ? (
        <Text style={styles.endText}>
          {t("adafin.reader.chapter_end", { number: chapter.number })}
        </Text>
      ) : null}
      <View style={styles.endButton}>
        <Button color='purple' onPress={() => leaveTo(next)}>
          {next
            ? t("adafin.reader.next_chapter")
            : t("adafin.reader.back_to_title", {
                title: seriesTitle ?? t("adafin.manhwa.library"),
              })}
        </Button>
      </View>
    </View>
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
          const uri = urlOf(item.number);
          return (
            // Keyed by page: a recycled cell must not keep another page's
            // retry state.
            <PageView
              key={item.number}
              page={item}
              count={count}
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
        position={position}
        count={count}
        onBack={() => leaveTo(undefined)}
        onPrevious={previous ? () => leaveTo(previous) : undefined}
        onNext={next ? () => leaveTo(next) : undefined}
        onDownload={onDownload}
        downloaded={downloaded}
      />
    </View>
  );
};

/** A state that replaces the strip, with a way back. */
const StateScreen: React.FC<{
  title: string;
  onBack: () => void;
  children: React.ReactNode;
}> = ({ title, onBack, children }) => (
  <View style={styles.root}>
    <View style={{ flex: 1 }}>{children}</View>
    <ReaderChrome
      visible
      title={title}
      position={0}
      count={0}
      onBack={onBack}
    />
  </View>
);

/**
 * The online reader (app-v1-spec §2.5): one chapter as a vertical strip,
 * opened at the newer of this device's last read and the server's.
 */
export const ReaderScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  useKeepAwake();
  const params = useLocalSearchParams<{
    bookId: string;
    seriesId?: string;
    page?: string;
  }>();
  const bookId = params.bookId;
  const seriesId = params.seriesId ?? "";
  const routePage = params.page ? Number(params.page) : undefined;

  const { session, feature, access, generation, server, userId } =
    useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId || undefined);
  const pages = useChapterPages(bookId);
  const [failure, setFailure] = useState<ChapterFailure | null>(null);
  const [reloads, setReloads] = useState(0);
  const { showActionSheetWithOptions } = useActionSheet();
  const downloadActions = useDownloadActions();

  // Offline chapters (§2.5 "Source of pages"): a downloaded chapter is read
  // from disk only, unless the server has a newer edition and is reachable;
  // a chapter still downloading uses the pages it has and fetches the rest.
  const ready = access.state === "ready";
  const owner = useAtomValue(downloadOwnerAtom);
  const record = useDownloadRecord(bookId);
  const records = useDownloadRecords();
  const copyVersion = record?.copy?.downloadedAt;
  const manifest = useMemo(
    () =>
      owner && copyVersion
        ? expoChapterFiles.readManifest(owner, bookId)
        : undefined,
    // A new copy has a new download time.
    [owner, bookId, copyVersion],
  );
  const local = manifest && (!ready || !record?.stale) ? manifest : undefined;
  const localPages = useMemo(
    () => (local ? manifestPages(local) : undefined),
    [local],
  );
  const downloading = Boolean(record?.job);
  const localUriOf = useMemo(() => {
    if (!owner) return undefined;
    if (local) {
      const files = new Map(local.pages.map((page) => [page.n, page.file]));
      return (page: ReaderPage) => {
        const file = files.get(page.number);
        return file
          ? expoChapterFiles.committedPageUri(owner, bookId, file)
          : undefined;
      };
    }
    if (downloading) {
      return (page: ReaderPage) =>
        expoChapterFiles.localPageUri(owner, bookId, pageFileName(page));
    }
    return undefined;
  }, [owner, bookId, local, downloading]);

  const series = library.data?.find((entry) => entry.id === seriesId);
  const seriesTitle = series?.title ?? record?.seriesTitle;
  // Without a session, the chapters around this one are the downloaded ones.
  const list = useMemo(
    () => (ready ? (chapters.data ?? []) : offlineChapters(records, seriesId)),
    [ready, chapters.data, records, seriesId],
  );
  const index = list.findIndex((entry) => entry.id === bookId);
  const chapter = index >= 0 ? list[index] : undefined;
  const previous = index > 0 ? list[index - 1] : undefined;
  const next = index >= 0 ? list[index + 1] : undefined;
  const title = chapter
    ? t("adafin.manhwa.chapter_number", { number: chapter.number })
    : t("adafin.manhwa.chapter");

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);
  const onOpenChapter = useCallback(
    (target: Chapter) => router.replace(manhwaReaderHref(seriesId, target.id)),
    [router, seriesId],
  );
  const reload = () => {
    setFailure(null);
    setReloads((value) => value + 1);
    void pages.refetch();
    void chapters.refetch();
  };

  // The download menu, online with the chapter list there (§2.6).
  const seriesRef = seriesId
    ? { id: seriesId, title: seriesTitle ?? "", coverUrl: series?.coverUrl }
    : undefined;
  const loaded = ready ? chapters.data : undefined;
  const onDownload =
    seriesRef && loaded && chapter
      ? () => {
          const isRead = (entry: Chapter) => {
            const queued = queuedProgress(entry.id);
            return queued
              ? queued.position >= queued.pagesCount
              : entry.progress?.completed === true;
          };
          const items = [
            {
              label: record
                ? t("adafin.downloads.chapter_options", {
                    number: chapter.number,
                  })
                : t("adafin.downloads.download_this_chapter"),
              run: () => downloadActions.chapterMenu(seriesRef, chapter),
            },
            {
              label: t("adafin.downloads.download_next", {
                number: MANHWA_DOWNLOAD_NEXT_COUNT,
              }),
              run: () =>
                void downloadActions.downloadMany(
                  seriesRef,
                  unreadChapters(loaded, isRead, {
                    afterBookId: chapter.id,
                    limit: MANHWA_DOWNLOAD_NEXT_COUNT,
                  }),
                ),
            },
            {
              label: t("adafin.downloads.download_all_unread"),
              run: () =>
                void downloadActions.downloadMany(
                  seriesRef,
                  unreadChapters(loaded, isRead),
                ),
            },
          ];
          const options = [
            ...items.map((item) => item.label),
            t("adafin.downloads.cancel"),
          ];
          showActionSheetWithOptions(
            { options, cancelButtonIndex: options.length - 1 },
            (picked) => {
              if (picked !== undefined && picked < items.length) {
                items[picked].run();
              }
            },
          );
        }
      : undefined;

  if (local && localPages && owner) {
    // Online, wait for the chapter list as below (it carries the server's
    // saved page); offline, the downloaded chapters stand in for it.
    if (ready && seriesId && chapters.isPending) {
      return (
        <StateScreen title={title} onBack={onBack}>
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <Loader />
          </View>
        </StateScreen>
      );
    }
    return (
      <ReaderStrip
        key={`${bookId}:local:${reloads}`}
        session={ready ? session : null}
        komgaUrl={feature?.komgaUrl ?? ""}
        localUriOf={localUriOf}
        onDownload={onDownload}
        downloaded
        scope={{ serverKey: server, userId }}
        bookId={bookId}
        seriesId={seriesId}
        pages={localPages}
        chapter={chapter}
        routePage={routePage}
        title={title}
        seriesTitle={seriesTitle}
        previous={previous}
        next={next}
        generation={generation}
        onBack={onBack}
        onOpenChapter={onOpenChapter}
        onChapterFailure={setFailure}
      />
    );
  }

  if (access.state !== "ready" && access.state !== "connecting") {
    return (
      <StateScreen title={title} onBack={onBack}>
        <AccessStateView
          access={access}
          onRetry={() => void session?.exchange()}
        />
      </StateScreen>
    );
  }

  const changed =
    failure === "chapter_changed" ||
    (pages.error instanceof ManhwaHttpError && pages.error.status === 404) ||
    (pages.isSuccess && pages.data.length === 0);
  if (changed) {
    return (
      <StateScreen title={title} onBack={onBack}>
        <StateView
          icon='refresh-circle-outline'
          title={t("adafin.reader.chapter_changed_title")}
          message={t("adafin.reader.chapter_changed_message")}
          actionLabel={t("adafin.reader.reload_chapter")}
          onAction={reload}
          busy={pages.isFetching}
        />
      </StateScreen>
    );
  }
  if (failure === "no_access") {
    return (
      <StateScreen title={title} onBack={onBack}>
        <StateView
          icon='lock-closed-outline'
          title={t("adafin.manhwa.no_title_access")}
        />
      </StateScreen>
    );
  }
  if (pages.isError) {
    return (
      <StateScreen title={title} onBack={onBack}>
        <RequestErrorView
          error={pages.error}
          onRetry={() => void pages.refetch()}
          busy={pages.isFetching}
        />
      </StateScreen>
    );
  }

  // The chapter list carries the server's saved page: wait for it (it is
  // usually cached from the series page) so the chapter opens in the right
  // place, unless it failed, in which case the library's target stands in.
  const waitingForChapters = Boolean(seriesId) && chapters.isPending;
  if (
    !pages.data ||
    waitingForChapters ||
    !session ||
    !feature ||
    access.state !== "ready"
  ) {
    return (
      <StateScreen title={title} onBack={onBack}>
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <Loader />
        </View>
      </StateScreen>
    );
  }

  return (
    <ReaderStrip
      key={`${bookId}:${reloads}`}
      session={session}
      komgaUrl={feature.komgaUrl}
      localUriOf={localUriOf}
      onDownload={onDownload}
      downloaded={Boolean(record?.copy)}
      scope={{ serverKey: server, userId }}
      bookId={bookId}
      seriesId={seriesId}
      pages={pages.data}
      chapter={chapter}
      routePage={routePage}
      title={title}
      seriesTitle={seriesTitle}
      previous={previous}
      next={next}
      generation={generation}
      onBack={onBack}
      onOpenChapter={onOpenChapter}
      onChapterFailure={setFailure}
    />
  );
};
