import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Loader } from "@/components/Loader";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { expoChapterFiles } from "@/features/manhwa/downloads/chapterFiles";
import { offlineChapters } from "@/features/manhwa/downloads/downloadIndex";
import {
  downloadOwnerAtom,
  offlineSeries,
} from "@/features/manhwa/downloads/downloads";
import {
  manifestPages,
  pageFileName,
} from "@/features/manhwa/downloads/manifest";
import { unreadChapters } from "@/features/manhwa/downloads/selection";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import {
  useDownloadRecord,
  useDownloadRecords,
} from "@/features/manhwa/downloads/useDownloads";
import { manhwaReaderHref } from "@/features/manhwa/library/navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "@/features/manhwa/library/queries";
import {
  AccessStateView,
  RequestErrorView,
  StateView,
} from "@/features/manhwa/library/StateView";
import { queuedProgress } from "@/features/manhwa/progress/progressSync";
import { ManhwaHttpError } from "@/features/manhwa/session/ManhwaSession";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import type { ManhwaCardOptions } from "@/utils/media/fromManhwa";
import { readsFromServer } from "@/utils/network/connectivity";
import { useDeviceOnline } from "@/utils/network/useDeviceOnline";
import { perfStep } from "@/utils/perf/trace";
import { type ChapterSource } from "./chapterEnd";
import { type ReaderPage } from "./pages";
import { useChapterPages } from "./queries";
import { ReaderChrome } from "./ReaderChrome";
import { type ChaptersSheetSource, ReaderStrip } from "./ReaderStrip";
import { useChapterRecovery } from "./useChapterRecovery";

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tide.reader },
});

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
 * The online reader: one chapter as a vertical strip, opened at the newer of
 * this device's last read and the server's.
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

  const {
    session,
    source: manhwaSource,
    access,
    generation,
    server,
    userId,
  } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId || undefined, library);
  const pages = useChapterPages(bookId);
  // Performance trace: where the tap's wait for the first page stands.
  useEffect(() => perfStep("reader.firstPage", "screen"), []);
  useEffect(() => {
    if (pages.isSuccess) perfStep("reader.firstPage", "pageList");
  }, [pages.isSuccess]);
  const [reloads, setReloads] = useState(0);
  // An image that answers 404 asks for the list again once (api 2's tiles
  // name the chapter's version); a new list draws the strip again.
  const recovery = useChapterRecovery({
    pages: pages.data,
    refetch: pages.refetch,
    reload: () => setReloads((value) => value + 1),
  });
  const failure = recovery.failure;
  const { showActionSheetWithOptions } = useActionSheet();
  const downloadActions = useDownloadActions();

  // Offline chapters: a downloaded chapter is read from disk only, unless the
  // server has a newer edition and is reachable; a chapter still downloading
  // uses the pages it has and fetches the rest. The session stays "ready" for a
  // while after the connection goes, so the device's own connectivity decides
  // too.
  const online = useDeviceOnline();
  const ready = readsFromServer(access.state, online);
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
  const source: ChapterSource = ready ? "server" : "downloads";
  const isDownloaded = useCallback(
    (id: string) => records.some((entry) => entry.bookId === id && entry.copy),
    [records],
  );
  // Without a session, the chapters around this one are the downloaded ones.
  const list = useMemo(
    () => (ready ? (chapters.data ?? []) : offlineChapters(records, seriesId)),
    [ready, chapters.data, records, seriesId],
  );
  // The chapter after this one by the server's list, cached or fresh, even
  // offline (the downloads' list can skip chapters): Continue moves on to it
  // once this one is finished.
  const nextChapter = useMemo(() => {
    const all = chapters.data;
    const at = all ? all.findIndex((entry) => entry.id === bookId) : -1;
    const after = all && at >= 0 ? all[at + 1] : undefined;
    return after
      ? { bookId: after.id, number: after.number, pages: after.pagesCount }
      : undefined;
  }, [chapters.data, bookId]);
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
    recovery.clear();
    setReloads((value) => value + 1);
    void pages.refetch();
    void chapters.refetch();
  };

  // The download menu, online with the chapter list there.
  const seriesRef = useMemo(
    () =>
      seriesId
        ? { id: seriesId, title: seriesTitle ?? "", coverUrl: series?.coverUrl }
        : undefined,
    [seriesId, seriesTitle, series?.coverUrl],
  );

  // The Chapters sheet: the series page's rows over the reader's list.
  const cardOptions = useMemo<ManhwaCardOptions>(
    () => ({
      t,
      imageHeaders: (uri: string) => session?.imageHeaders(uri),
      admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
    }),
    [t, session],
  );
  const sheetSeries = useMemo(
    () => series ?? (seriesId ? offlineSeries(records, seriesId) : undefined),
    [series, seriesId, records],
  );
  const chaptersSheet = useMemo<ChaptersSheetSource | undefined>(
    () =>
      sheetSeries && seriesRef && list.length > 0
        ? {
            chapters: list,
            series: sheetSeries,
            seriesRef,
            cardOptions,
            onMenu: downloadActions.chapterMenu,
          }
        : undefined,
    [sheetSeries, seriesRef, list, cardOptions, downloadActions.chapterMenu],
  );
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
        manhwaSource={ready ? manhwaSource : undefined}
        localUriOf={localUriOf}
        onDownload={onDownload}
        source={source}
        isDownloaded={isDownloaded}
        chaptersSheet={chaptersSheet}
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
        nextChapter={nextChapter}
        generation={generation}
        onBack={onBack}
        onOpenChapter={onOpenChapter}
        onChapterFailure={recovery.report}
      />
    );
  }

  // Offline and not on the device: nothing to draw, and no retry to offer
  // until the connection is back (the screen follows it).
  if (!online) {
    return (
      <StateScreen title={title} onBack={onBack}>
        <StateView
          icon='cloud-offline-outline'
          title={t("adafin.reader.not_downloaded")}
          message={t("adafin.reader.offline_not_downloaded_message")}
        />
      </StateScreen>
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
  const unreadable =
    failure === "unreadable" ||
    (pages.error instanceof ManhwaHttpError && pages.error.status === 422);
  if (unreadable) {
    return (
      <StateScreen title={title} onBack={onBack}>
        <StateView
          icon='alert-circle-outline'
          title={t("adafin.reader.chapter_unreadable_title")}
          message={t("adafin.reader.chapter_unreadable_message")}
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
    !manhwaSource ||
    access.state !== "ready" ||
    recovery.recovering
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
      manhwaSource={manhwaSource}
      localUriOf={localUriOf}
      onDownload={onDownload}
      source={source}
      isDownloaded={isDownloaded}
      chaptersSheet={chaptersSheet}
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
      nextChapter={nextChapter}
      generation={generation}
      onBack={onBack}
      onOpenChapter={onOpenChapter}
      onChapterFailure={recovery.report}
    />
  );
};
