import { Ionicons } from "@expo/vector-icons";
import { useNetInfo } from "@react-native-community/netinfo";
import { useLocalSearchParams } from "expo-router";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DETAIL_CHAPTER_ORDER_STORAGE_KEY,
  MANHWA_DOWNLOAD_NEXT_COUNT,
} from "@/adafin/constants";
import { tide } from "@/adafin/design/colors";
import { DownloadControl } from "@/adafin/design/components/DownloadControl";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { UnitRow, UnitSeparator } from "@/adafin/design/components/UnitRow";
import { layout, radii } from "@/adafin/design/space";
import {
  type DetailAction,
  DetailActions,
} from "@/adafin/detail/DetailActions";
import { DetailHero } from "@/adafin/detail/DetailHero";
import { DetailOverview } from "@/adafin/detail/DetailOverview";
import { DetailPrimary } from "@/adafin/detail/DetailPrimary";
import {
  type ChapterOrder,
  chapterControl,
  manhwaMeta,
  manhwaPrimary,
  manhwaProgress,
  orderChapters,
  releaseLine,
  seriesControl,
} from "@/adafin/detail/manhwa/presentation";
import { UnitsHeader } from "@/adafin/detail/UnitsHeader";
import { useDetailHeader } from "@/adafin/detail/useDetailHeader";
import { type Chapter, filterChapters } from "@/adafin/manhwa/api/chapters";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import {
  downloadStatus,
  offlineChapters,
} from "@/adafin/manhwa/downloads/downloadIndex";
import {
  isChapterRead,
  offlineSeries,
  removeDownloads,
  type SeriesRef,
} from "@/adafin/manhwa/downloads/downloads";
import { unreadChapters } from "@/adafin/manhwa/downloads/selection";
import { useDownloadActions } from "@/adafin/manhwa/downloads/useDownloadActions";
import {
  useDownloadEngineState,
  useDownloadRecord,
  useDownloadRecords,
  useManhwaOffline,
} from "@/adafin/manhwa/downloads/useDownloads";
import { useNewestPlace } from "@/adafin/manhwa/progress/places";
import { queuedProgress } from "@/adafin/manhwa/progress/progressSync";
import { manhwaLimiter } from "@/adafin/manhwa/session/state";
import {
  fromManhwaSeries,
  type ManhwaCardOptions,
  unitFromManhwaChapter,
} from "@/adafin/media/fromManhwa";
import { Loader } from "@/components/Loader";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { storage } from "@/utils/mmkv";
import { manhwaReaderHref } from "./navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "./queries";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { manhwaStyles } from "./styles";

/** A chapter counts as read once the reader's queued read or the server says so. */
const isRead = (chapter: Chapter) => {
  const queued = queuedProgress(chapter.id);
  return queued
    ? queued.position >= queued.pagesCount
    : chapter.progress?.completed === true;
};

const readOrder = (): ChapterOrder =>
  storage.getString(DETAIL_CHAPTER_ORDER_STORAGE_KEY) === "oldest"
    ? "oldest"
    : "newest";

/**
 * One chapter on the series page (design brief §4.4 slot 6): the M7 unit
 * row with the cover standing in for a thumbnail (decision 7: the blurred
 * cover until the bridge serves first pages), pages and status ("New" in
 * accent, "Read", "N pages left"), and the one download control. A tap opens
 * the reader, which picks its own resume place; a long press or a press on
 * the control opens the chapter's download menu (download, cancel, retry,
 * remove), as before.
 */
const ChapterRow = memo(function ChapterRow({
  chapter,
  series,
  seriesRef,
  cardOptions,
  onOpen,
  onMenu,
}: {
  chapter: Chapter;
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onOpen: (bookId: string) => void;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
}) {
  const { t } = useTranslation();
  const record = useDownloadRecord(chapter.id);
  const status = downloadStatus(record);
  const unit = useMemo(() => {
    const base = unitFromManhwaChapter(chapter, series, {
      ...cardOptions,
      downloaded: Boolean(record?.copy),
    });
    if (status !== "stale") return base;
    const stale = t("adafin.downloads.status.stale");
    return {
      ...base,
      statusLabel: base.statusLabel ? `${base.statusLabel} · ${stale}` : stale,
      accessibilityLabel: `${base.accessibilityLabel}, ${stale}`,
    };
  }, [chapter, series, cardOptions, record?.copy, status, t]);

  return (
    <UnitRow
      unit={unit}
      onPress={() => onOpen(chapter.id)}
      onLongPress={() => onMenu(seriesRef, chapter)}
      trailing={
        <ChapterDownloadControl
          bookId={chapter.id}
          onPress={() => onMenu(seriesRef, chapter)}
        />
      }
    />
  );
});

/**
 * A chapter's download control. It alone follows the engine's pages, so a
 * page landing redraws one ring, not every row's artwork.
 */
function ChapterDownloadControl({
  bookId,
  onPress,
}: {
  bookId: string;
  onPress: () => void;
}) {
  const record = useDownloadRecord(bookId);
  const { blocker, progress } = useDownloadEngineState();
  const control = chapterControl(
    downloadStatus(record),
    blocker,
    progress(bookId),
  );
  return (
    <DownloadControl
      status={control.status}
      progress={control.progress}
      onPress={onPress}
    />
  );
}

/**
 * The actions row's download control, showing the series' downloads. It
 * reads the engine itself, so a page landing redraws this control and the
 * row of the chapter in progress, not the whole page.
 */
function SeriesDownloadControl({
  seriesId,
  chapterCount,
  onPress,
}: {
  seriesId: string;
  chapterCount: number;
  onPress: () => void;
}) {
  const records = useDownloadRecords();
  const { blocker } = useDownloadEngineState();
  const state = seriesControl(records, seriesId, chapterCount, blocker);
  return (
    <DownloadControl
      status={state.status}
      progress={state.progress}
      onPress={onPress}
    />
  );
}

/** A series' detail page and chapter list (app-v1-spec §2.4), on the M11 template. */
export const SeriesDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { seriesId, offline: offlineParam } = useLocalSearchParams<{
    seriesId: string;
    offline?: string;
  }>();
  // Opened from Downloads (M12): the downloaded chapters only, as a
  // downloaded show opens on its downloaded episodes.
  const fromDownloads = offlineParam === "true";
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access, server, userId } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<ChapterOrder>(readOrder);
  const records = useDownloadRecords();
  const serviceOffline = useManhwaOffline(access);
  const offline = serviceOffline || fromDownloads;
  const network = useNetInfo();
  const actions = useDownloadActions();
  // The device's newest read wins over a library that has not caught up
  // (M10's rule for Home and Read): Resume opens where you just were.
  const newestPlace = useNewestPlace({ server, userId });
  useDetailHeader();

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
          ? offlineSeries(records, seriesId)
          : undefined,
    [librarySeries, newestPlace, offline, seriesId, records],
  );
  const chapterList = offline ? offlineList : chapters.data;

  const visibleChapters = useMemo(
    () => orderChapters(filterChapters(chapterList ?? [], query), order),
    [chapterList, query, order],
  );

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

  const toggleOrder = useCallback(() => {
    setOrder((current) => {
      const next = current === "newest" ? "oldest" : "newest";
      storage.set(DETAIL_CHAPTER_ORDER_STORAGE_KEY, next);
      return next;
    });
  }, []);

  // The bulk downloads that were the header's menu (§2.4): the next five
  // unread are the actions row's Download, the rest are in More.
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
  // Offline it counts what is on the device: online from Downloads, the
  // library's series counts every chapter on the server.
  const progress = manhwaProgress(
    t,
    offline ? { ...series, chapters: offlineList.length } : series,
    offline,
  );

  const detailActions: DetailAction[] = [];
  if (loadedChapters && loadedChapters.length > 0) {
    const nextUnread = () =>
      void actions.downloadMany(
        seriesRef,
        unreadChapters(loadedChapters, isRead, {
          limit: MANHWA_DOWNLOAD_NEXT_COUNT,
        }),
      );
    detailActions.push(
      {
        key: "download",
        label: t("adafin.detail.download_next", {
          count: MANHWA_DOWNLOAD_NEXT_COUNT,
        }),
        control: actions.estimating ? (
          <Loader />
        ) : (
          <SeriesDownloadControl
            seriesId={series.id}
            chapterCount={loadedChapters.length}
            onPress={nextUnread}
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
      {chapterList && chapterList.length > 0 ? (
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
    <FlatList
      data={visibleChapters}
      keyExtractor={(chapter) => chapter.id}
      contentInsetAdjustmentBehavior='never'
      keyboardDismissMode='on-drag'
      keyboardShouldPersistTaps='handled'
      ListHeaderComponent={listHeader}
      ListEmptyComponent={listEmpty}
      ItemSeparatorComponent={UnitSeparator}
      // A chapter list runs to hundreds of rows, each with artwork.
      initialNumToRender={12}
      windowSize={7}
      contentContainerStyle={{
        paddingBottom: insets.bottom + 100,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      refreshControl={
        <RefreshControl
          refreshing={
            (chapters.isRefetching || library.isRefetching) &&
            !chapters.isLoading
          }
          onRefresh={() => {
            void library.refetch();
            void chapters.refetch();
          }}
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
        />
      )}
    />
  );
};

const styles = StyleSheet.create({
  order: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  pressed: { opacity: 0.6 },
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
