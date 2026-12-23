import { Ionicons } from "@expo/vector-icons";
import { useNetInfo } from "@react-native-community/netinfo";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Loader } from "@/components/Loader";
import { DETAIL_CHAPTER_ORDER_STORAGE_KEY } from "@/constants/Detail";
import {
  MANHWA_DOWNLOAD_NEXT_COUNT,
  MANHWA_LIST_WITHOUT_SEARCH,
} from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import {
  type ControlCell,
  DownloadControl,
} from "@/design/components/DownloadControl";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { UnitSeparator } from "@/design/components/UnitRow";
import { layout, radii, sizes } from "@/design/space";
import {
  type DetailAction,
  DetailActions,
} from "@/features/detail/DetailActions";
import { DetailHero } from "@/features/detail/DetailHero";
import { DetailOverview } from "@/features/detail/DetailOverview";
import { DetailPage } from "@/features/detail/DetailPage";
import { DetailPrimary } from "@/features/detail/DetailPrimary";
import { ChapterRow } from "@/features/detail/manhwa/ChapterRow";
import {
  type ChapterOrder,
  manhwaMeta,
  manhwaPrimary,
  manhwaProgress,
  orderChapters,
  releaseLine,
  seriesControl,
} from "@/features/detail/manhwa/presentation";
import { UnitsHeader } from "@/features/detail/UnitsHeader";
import { useDetailHeader } from "@/features/detail/useDetailHeader";
import { type Chapter, filterChapters } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { offlineChapters } from "@/features/manhwa/downloads/downloadIndex";
import {
  isChapterRead,
  offlineSeries,
  removeDownloads,
  type SeriesRef,
} from "@/features/manhwa/downloads/downloads";
import {
  nextUnread,
  unreadChapters,
} from "@/features/manhwa/downloads/selection";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import {
  useDownloadEngineState,
  useDownloadRecords,
  useManhwaOffline,
} from "@/features/manhwa/downloads/useDownloads";
import { isRead } from "@/features/manhwa/progress/chapterRead";
import { offlineResume } from "@/features/manhwa/progress/offlineResume";
import {
  useKnownPlaces,
  useNewestPlace,
} from "@/features/manhwa/progress/places";
import { queuedProgress } from "@/features/manhwa/progress/progressSync";
import { usePrefetchChapterStart } from "@/features/manhwa/reader/prefetch";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { PullRefreshControl } from "@/modules/pull-refresh";
import {
  fromManhwaSeries,
  type ManhwaCardOptions,
} from "@/utils/media/fromManhwa";
import { storage } from "@/utils/mmkv";
import { manhwaReaderHref } from "./navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "./queries";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { manhwaStyles } from "./styles";
import { useChapterMarks } from "./useChapterMarks";

const withOfflineResume = (
  series: LibrarySeries | undefined,
  chapters: readonly Chapter[],
  place: Parameters<typeof offlineResume>[2],
) => (series ? offlineResume(series, chapters, place) : undefined);

const readOrder = (): ChapterOrder =>
  storage.getString(DETAIL_CHAPTER_ORDER_STORAGE_KEY) === "oldest"
    ? "oldest"
    : "newest";

// Reads the engine itself, so a page landing redraws this, not the whole page.
function SeriesDownloadControl({
  seriesId,
  chapterCount,
  onPress,
  cell,
}: {
  seriesId: string;
  chapterCount: number;
  onPress: () => void;
  cell: ControlCell;
}) {
  const records = useDownloadRecords();
  const { blocker } = useDownloadEngineState();
  const state = seriesControl(records, seriesId, chapterCount, blocker);
  return (
    <DownloadControl
      status={state.status}
      progress={state.progress}
      onPress={onPress}
      cell={cell}
    />
  );
}

export const SeriesDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const { seriesId, offline: offlineParam } = useLocalSearchParams<{
    seriesId: string;
    offline?: string;
  }>();
  // Opened from Downloads: the downloaded chapters only.
  const fromDownloads = offlineParam === "true";
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access, server, userId } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId, library);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<ChapterOrder>(readOrder);
  const records = useDownloadRecords();
  const serviceOffline = useManhwaOffline(access);
  const offline = serviceOffline || fromDownloads;
  const network = useNetInfo();
  const actions = useDownloadActions();
  // The device's newest read wins over a library that has not caught up.
  const newestPlace = useNewestPlace({ server, userId });
  const places = useKnownPlaces({ server, userId });

  const offlineList = useMemo(
    () => (offline && seriesId ? offlineChapters(records, seriesId) : []),
    [offline, records, seriesId],
  );
  const librarySeries = library.data?.find((entry) => entry.id === seriesId);
  // One object while nothing changes, so the memoised rows stay as they are.
  const series = useMemo(
    () =>
      librarySeries
        ? newestPlace(librarySeries)
        : offline && seriesId
          ? withOfflineResume(
              offlineSeries(records, seriesId),
              offlineList,
              places.get(seriesId),
            )
          : undefined,
    [
      librarySeries,
      newestPlace,
      offline,
      seriesId,
      records,
      offlineList,
      places,
    ],
  );
  const { onScroll, onTitleLayout } = useDetailHeader(series?.title);
  const chapterList = offline ? offlineList : chapters.data;

  const visibleChapters = useMemo(
    () => orderChapters(filterChapters(chapterList ?? [], query), order),
    [chapterList, query, order],
  );

  // Prefetches what Read opens, unless it is downloaded or we are offline.
  const openTarget = series
    ? manhwaPrimary(t, series, chapterList?.[0])?.target
    : undefined;
  const openDownloaded = records.some(
    (record) => record.bookId === openTarget?.bookId && record.copy,
  );
  usePrefetchChapterStart(openTarget, !offline && !openDownloaded);

  const cardOptions = useMemo<ManhwaCardOptions>(
    () => ({
      t,
      imageHeaders: (uri: string) => session?.imageHeaders(uri),
      admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
    }),
    [t, session],
  );

  const open = useCallback(
    (bookId: string, page?: number) => {
      if (seriesId) router.push(manhwaReaderHref(seriesId, bookId, page));
    },
    [router, seriesId],
  );

  const seriesRef = useMemo<SeriesRef | undefined>(
    () =>
      series
        ? { id: series.id, title: series.title, coverUrl: series.coverUrl }
        : undefined,
    [series?.id, series?.title, series?.coverUrl],
  );
  const loadedChapters = !offline ? chapters.data : undefined;

  const marksOf = useChapterMarks(seriesId, loadedChapters);
  const { chapterItems, showChapterMenu } = actions;
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    serviceOffline && session
      ? session.exchange()
      : Promise.all([library.refetch(), chapters.refetch()]),
  );

  const longPressMenu = useCallback(
    (ref: SeriesRef, chapter: Chapter) =>
      showChapterMenu(chapter, [
        ...marksOf(chapter),
        ...chapterItems(ref, chapter),
      ]),
    [marksOf, chapterItems, showChapterMenu],
  );

  const toggleOrder = useCallback(() => {
    setOrder((current) => {
      const next = current === "newest" ? "oldest" : "newest";
      storage.set(DETAIL_CHAPTER_ORDER_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const moreMenu = useCallback(() => {
    if (!seriesRef || !loadedChapters) return;
    const items: { label: string; run: () => void; destructive?: boolean }[] = [
      {
        label: t("adafin.downloads.download_all_unread"),
        run: () =>
          void actions.downloadMany(
            seriesRef,
            unreadChapters(loadedChapters, isRead),
          ),
      },
      {
        label: t("adafin.downloads.download_all"),
        run: () => void actions.downloadMany(seriesRef, loadedChapters),
      },
      {
        label: t("adafin.downloads.remove_read"),
        destructive: true,
        run: () => {
          const read = new Set(
            loadedChapters.filter(isRead).map((chapter) => chapter.id),
          );
          void removeDownloads(
            (record) =>
              record.seriesId === seriesRef.id &&
              (read.has(record.bookId) ||
                isChapterRead(record, queuedProgress(record.bookId))),
          );
        },
      },
    ];
    const options = [
      ...items.map((item) => item.label),
      t("adafin.downloads.cancel"),
    ];
    showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: items.findIndex((item) => item.destructive),
      },
      (index) => {
        if (index !== undefined && index < items.length) items[index].run();
      },
    );
  }, [seriesRef, loadedChapters, actions, showActionSheetWithOptions, t]);

  if (!offline && access.state !== "ready" && access.state !== "connecting") {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <AccessStateView
          access={access}
          onRetry={() => void session?.exchange()}
        />
      </ScrollView>
    );
  }
  if (!series || !seriesRef) {
    if (offline) {
      return (
        <ScrollView
          contentInsetAdjustmentBehavior='automatic'
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <AccessStateView
            access={{ state: "unavailable" }}
            onRetry={() => void session?.exchange()}
          />
        </ScrollView>
      );
    }
    if (library.isError) {
      return (
        <ScrollView
          contentInsetAdjustmentBehavior='automatic'
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <RequestErrorView
            error={library.error}
            onRetry={() => library.refetch()}
            busy={library.isFetching}
          />
        </ScrollView>
      );
    }
    if (library.isPending || access.state === "connecting") {
      return (
        <View style={manhwaStyles.centered}>
          <Loader />
        </View>
      );
    }
    return (
      <StateView
        icon='help-circle-outline'
        title={t("adafin.manhwa.title_gone")}
      />
    );
  }

  const card = fromManhwaSeries(series, cardOptions);
  const primary = manhwaPrimary(t, series, chapterList?.[0]);
  // Offline it counts what is on the device.
  const progress = manhwaProgress(
    t,
    offline ? { ...series, chapters: offlineList.length } : series,
    offline,
  );

  const detailActions: DetailAction[] = [];
  if (loadedChapters && loadedChapters.length > 0) {
    const downloadNext = () =>
      void actions.downloadMany(
        seriesRef,
        nextUnread(
          loadedChapters,
          isRead,
          openTarget?.bookId,
          MANHWA_DOWNLOAD_NEXT_COUNT,
        ),
      );
    detailActions.push(
      {
        key: "download",
        label: t("adafin.detail.download_next", {
          count: MANHWA_DOWNLOAD_NEXT_COUNT,
        }),
        control: (cell) =>
          actions.estimating ? (
            <View style={cell.style}>
              <View style={styles.estimating}>
                <Loader />
              </View>
              {cell.word}
            </View>
          ) : (
            <SeriesDownloadControl
              cell={cell}
              seriesId={series.id}
              chapterCount={loadedChapters.length}
              onPress={downloadNext}
            />
          ),
      },
      {
        key: "more",
        label: t("adafin.detail.more_action"),
        icon: "moreCircle",
        accessibilityLabel: t("adafin.detail.more_options"),
        onPress: moreMenu,
      },
    );
  }

  const listHeader = (
    <View>
      <DetailHero
        poster={card.poster}
        kind='manhwa'
        eyebrow={card.mediaLabel}
        title={series.title}
        onTitleLayout={onTitleLayout}
        meta={manhwaMeta(t, series)}
      />
      <DetailPrimary
        label={primary?.label}
        icon='read'
        onPress={
          primary
            ? () => open(primary.target.bookId, primary.target.page)
            : undefined
        }
        progressLine={progress.line}
        progressSide={primary?.side}
        fraction={progress.fraction}
        release={releaseLine(t, series.newChapters)}
      />
      <DetailActions actions={detailActions} />
      <DetailOverview text={series.description} />
      <UnitsHeader
        title={t("adafin.manhwa.chapters")}
        trailing={
          chapterList && chapterList.length > 1 ? (
            <Pressable
              onPress={toggleOrder}
              hitSlop={8}
              accessibilityRole='button'
              accessibilityLabel={t("adafin.detail.chapter_order", {
                order:
                  order === "newest"
                    ? t("adafin.detail.newest_first")
                    : t("adafin.detail.from_first"),
              })}
              style={({ pressed }) => [styles.order, pressed && styles.pressed]}
            >
              <TideText variant='bodySmall' color='text2'>
                {order === "newest"
                  ? t("adafin.detail.newest_first")
                  : t("adafin.detail.from_first")}
              </TideText>
              <TideIcon name='chevronDown' size={13} color={tide.text2} />
            </Pressable>
          ) : null
        }
      />
      {offline ? (
        <View style={styles.offlineBanner}>
          <Ionicons name='cloud-offline-outline' size={18} color={tide.text2} />
          <TideText variant='secondary' color='text2' style={styles.flex}>
            {network.isConnected === false
              ? t("adafin.downloads.offline_banner")
              : serviceOffline
                ? t("adafin.downloads.unavailable_banner")
                : t("adafin.hub.downloaded_banner")}
          </TideText>
        </View>
      ) : null}
      {(chapterList?.length ?? 0) > MANHWA_LIST_WITHOUT_SEARCH || query ? (
        <View style={styles.search}>
          <TideIcon name='search' size={16} color={tide.text3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("adafin.manhwa.chapter_search_placeholder")}
            placeholderTextColor={tide.text3}
            keyboardType='numbers-and-punctuation'
            autoCorrect={false}
            autoCapitalize='none'
            clearButtonMode='while-editing'
            returnKeyType='search'
            style={styles.searchInput}
            accessibilityLabel={t("adafin.manhwa.chapter_search_placeholder")}
          />
        </View>
      ) : null}
    </View>
  );

  const listEmpty = offline ? (
    <StateView
      icon='document-text-outline'
      title={t("adafin.downloads.offline_none_title")}
      message={t("adafin.downloads.offline_none_message")}
    />
  ) : chapters.isPending ? (
    <View style={styles.loading}>
      <Loader />
    </View>
  ) : chapters.isError ? (
    <RequestErrorView
      error={chapters.error}
      onRetry={() => chapters.refetch()}
      busy={chapters.isFetching}
    />
  ) : (
    <StateView
      icon='document-text-outline'
      title={
        (chapters.data?.length ?? 0) === 0
          ? t("adafin.manhwa.no_chapters")
          : t("adafin.manhwa.no_chapter_results")
      }
    />
  );

  return (
    <DetailPage>
      <FlatList
        data={visibleChapters}
        keyExtractor={(chapter) => chapter.id}
        contentInsetAdjustmentBehavior='never'
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardDismissMode='on-drag'
        keyboardShouldPersistTaps='handled'
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={UnitSeparator}
        // A chapter list runs to hundreds of rows, each with artwork.
        initialNumToRender={12}
        windowSize={7}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 100 + miniBars,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        refreshControl={
          <PullRefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tide.text}
            progressViewOffset={insets.top}
          />
        }
        renderItem={({ item }) => (
          <ChapterRow
            chapter={item}
            series={series}
            seriesRef={seriesRef}
            cardOptions={cardOptions}
            onOpen={open}
            onMenu={actions.chapterMenu}
            onLongPress={longPressMenu}
          />
        )}
      />
    </DetailPage>
  );
};

const styles = StyleSheet.create({
  order: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  pressed: { opacity: 0.6 },
  estimating: { height: sizes.minTarget, justifyContent: "center" },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: layout.screenMargin,
    marginBottom: 12,
    padding: 12,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  flex: { flex: 1 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.capsule,
    backgroundColor: tide.surface2,
    marginHorizontal: layout.screenMargin,
    marginBottom: 8,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: tide.text,
    fontSize: 15,
    paddingVertical: 10,
    marginLeft: 8,
  },
  loading: { paddingVertical: 48, alignItems: "center" },
});
