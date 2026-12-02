import { useAtomValue } from "jotai";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  type ListRenderItem,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { currentCapabilitiesAtom } from "@/adafin/capabilities/atoms";
import { READ_SORT_STORAGE_KEY } from "@/adafin/constants";
import { tide } from "@/adafin/design/colors";
import { Chip } from "@/adafin/design/components/Chip";
import { EmptyState, FeedEnd } from "@/adafin/design/components/EmptyState";
import { FEATURED_HERO_TEXT_REACH } from "@/adafin/design/components/FeaturedHero";
import { GlassIconButton } from "@/adafin/design/components/GlassIconButton";
import { PosterCard } from "@/adafin/design/components/PosterCard";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { layout, radii, sizes } from "@/adafin/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/adafin/design/type";
import { useGridLayout } from "@/adafin/design/useGrid";
import { cardsFor, type HeroModel, heroModel } from "@/adafin/home/cards";
import type { HomeEntry } from "@/adafin/home/feed";
import { HomeHero } from "@/adafin/home/HomeHero";
import { HomeRow, HomeRowSkeleton } from "@/adafin/home/HomeRow";
import { useContinueMenu } from "@/adafin/home/useContinueMenu";
import { useHomeActions } from "@/adafin/home/useHomeActions";
import { useHomeCardContext } from "@/adafin/home/useHomeCardContext";
import { filterByTitle, type LibrarySeries } from "@/adafin/manhwa/api/library";
import { seriesDownloads } from "@/adafin/manhwa/downloads/downloadIndex";
import { offlineSeries } from "@/adafin/manhwa/downloads/downloads";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/adafin/manhwa/downloads/useDownloads";
import { manhwaSeriesHref } from "@/adafin/manhwa/library/navigation";
import { useManhwaContext } from "@/adafin/manhwa/library/queries";
import {
  AccessStateView,
  RequestErrorView,
} from "@/adafin/manhwa/library/StateView";
import type { CardModel } from "@/adafin/media/cardModel";
import { fromManhwaResume, fromManhwaSeries } from "@/adafin/media/fromManhwa";
import { manhwaRequestsOn } from "@/adafin/search/gating";
import { AccountButton } from "@/adafin/shell/AccountButton";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { storage } from "@/utils/mmkv";
import { NewChaptersSection } from "./NewChaptersSection";
import {
  readSort,
  SERIES_SORTS,
  type SeriesSort,
  sortSeries,
} from "./seriesSort";
import { useReadFeed } from "./useReadFeed";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;
const STATUS_BACKDROP_FADE = 60;
/** Continue reading's posters: a step larger than a shelf's (mockup B). */
const CONTINUE_POSTER_WIDTH = 132;

/**
 * The + for requesting a series (brief §2.1). Shown only when the server
 * offers manhwa requests and this build has their flow (`manhwaRequestsOn`,
 * M13): until then it is never drawn. It opens Search on Read's results,
 * where a series the library lacks is requested.
 */
function RequestButton({ glass }: { glass?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const capabilities = useAtomValue(currentCapabilitiesAtom);
  if (!manhwaRequestsOn(capabilities)) return null;
  const onPress = () =>
    router.navigate({
      pathname: "/(auth)/(tabs)/(search)",
      params: { scope: "read" },
    });
  return glass ? (
    <GlassIconButton
      icon='add'
      accessibilityLabel={t("adafin.read.request_series")}
      onPress={onPress}
    />
  ) : (
    <Chip
      icon='add'
      label={t("adafin.read.request_series")}
      onPress={onPress}
    />
  );
}

function ReadTrailing({ glass }: { glass?: boolean }) {
  return (
    <>
      <RequestButton glass={glass} />
      <AccountButton />
    </>
  );
}

/** Read's top without a hero: the title and the avatar where the hero has them. */
function ReadTopBar() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
      <TideText variant='largeTitle' accessibilityRole='header'>
        {t("adafin.shell.read")}
      </TideText>
      <View style={styles.trailing}>
        <ReadTrailing />
      </View>
    </View>
  );
}

function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.search}>
      <TideIcon name='search' size={16} color={tide.text2} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t("adafin.manhwa.search_placeholder")}
        placeholderTextColor={tide.text3}
        style={styles.searchInput}
        autoCapitalize='none'
        autoCorrect={false}
        clearButtonMode='while-editing'
        returnKeyType='search'
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        accessibilityLabel={t("adafin.manhwa.search_placeholder")}
      />
    </View>
  );
}

/**
 * The Read tab (M10, design brief §2; Direction B's hero over Direction A's
 * rows): the featured hero (new chapters first, else what you were reading),
 * Continue reading, New chapters by day, and All series with search. Offline,
 * the series with chapters on this device.
 */
export function ReadScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access } = useManhwaContext();
  const feed = useReadFeed();
  const { library } = feed;
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const records = useDownloadRecords();
  const offline = useManhwaOffline(access);
  const grid = useGridLayout();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SeriesSort>(() => readSort(storage));
  const [retrying, setRetrying] = useState(false);

  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );

  // Offline, the library is the series with chapters on this device.
  const offlineLibrary = useMemo(
    () =>
      offline
        ? seriesDownloads(records)
            .filter((entry) => entry.downloaded > 0)
            .map((entry) => offlineSeries(records, entry.seriesId))
            .filter((entry): entry is LibrarySeries => entry !== undefined)
        : [],
    [offline, records],
  );
  const all = offline ? offlineLibrary : (feed.series ?? []);
  const visible = useMemo(
    () => sortSeries(filterByTitle(all, query), sort),
    [all, query, sort],
  );

  const manhwaOptions = useCallback(
    (series: LibrarySeries) => ({
      t: context.t,
      ...context.manhwa,
      downloaded: context.downloadedSeries.has(series.id),
    }),
    [context],
  );
  const hero = useMemo(
    () =>
      offline
        ? []
        : feed.hero
            .map((entry) => heroModel(entry, context))
            .filter((model): model is HeroModel => model !== undefined),
    [offline, feed.hero, context],
  );
  const continueByKey = useMemo(
    () =>
      new Map<string, HomeEntry>(
        feed.continueReading.map((entry) => [entry.key, entry]),
      ),
    [feed.continueReading],
  );
  const continueCards = useMemo(
    () =>
      offline
        ? []
        : cardsFor(
            feed.continueReading,
            (entry) => {
              if (entry.source !== "manhwa") return undefined;
              const card = fromManhwaResume(entry.series, {
                ...manhwaOptions(entry.series),
                downloaded: context.downloadedBooks.has(
                  entry.series.resume?.bookId ?? "",
                ),
              });
              if (!card) return undefined;
              // A poster here (mockup A): "Chapter 52 · 49 pages left" under it.
              const left = card.progress?.left;
              return {
                ...card,
                id: entry.key,
                subtitle: [card.subtitle, left].filter(Boolean).join(" · "),
              };
            },
            context,
          ),
    [offline, feed.continueReading, manhwaOptions, context],
  );

  const continueMenu = useContinueMenu({
    open: actions.open,
    row: "continueReading",
  });
  const openContinueMenu = useCallback(
    (card: CardModel) => {
      const entry = continueByKey.get(card.id);
      if (entry) continueMenu(entry, card.title);
    },
    [continueByKey, continueMenu],
  );
  const openSeries = useCallback(
    (series: LibrarySeries) => router.push(manhwaSeriesHref(series.id)),
    [router],
  );
  const cover = useCallback(
    (series: LibrarySeries) =>
      fromManhwaSeries(series, manhwaOptions(series)).poster,
    [manhwaOptions],
  );

  const chooseSort = useCallback(() => {
    const labels = SERIES_SORTS.map((value) => t(`adafin.read.sort_${value}`));
    showActionSheetWithOptions(
      {
        title: t("adafin.read.sort_by"),
        options: [...labels, t("common.cancel")],
        cancelButtonIndex: labels.length,
      },
      (index) => {
        const next = index !== undefined ? SERIES_SORTS[index] : undefined;
        if (!next) return;
        setSort(next);
        storage.set(READ_SORT_STORAGE_KEY, next);
      },
    );
  }, [showActionSheetWithOptions, t]);

  const retryAccess = useCallback(async () => {
    if (!session) return;
    setRetrying(true);
    try {
      await session.exchange();
    } finally {
      setRetrying(false);
    }
  }, [session]);

  const refresh = useCallback(() => {
    if (offline) void retryAccess();
    else void library.refetch();
  }, [offline, retryAccess, library]);

  const renderItem = useCallback<ListRenderItem<LibrarySeries>>(
    ({ item }) => (
      <PosterCard
        card={fromManhwaSeries(item, manhwaOptions(item))}
        width={grid.cellWidth}
        onPress={() => openSeries(item)}
      />
    ),
    [manhwaOptions, grid.cellWidth, openSeries],
  );

  const bottomInset = insets.bottom + BOTTOM_CLEARANCE;

  // States without a library to show: the bar, and what is wrong. A library
  // already in memory (Home reads it too) shows while the session reconnects.
  const blocked = offline
    ? offlineLibrary.length === 0
    : !library.data && (access.state !== "ready" || library.isError);
  if (blocked) {
    return (
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior='never'
        contentContainerStyle={styles.grow}
      >
        <ReadTopBar />
        {offline ? (
          <AccessStateView
            access={{ state: "unavailable" }}
            onRetry={retryAccess}
            busy={retrying}
          />
        ) : access.state === "connecting" ? (
          <HomeRowSkeleton shape='poster' />
        ) : access.state !== "ready" ? (
          <AccessStateView
            access={access}
            onRetry={retryAccess}
            busy={retrying}
          />
        ) : (
          <RequestErrorView
            error={library.error}
            onRetry={() => library.refetch()}
            busy={library.isFetching}
          />
        )}
      </ScrollView>
    );
  }

  const loading = !offline && !library.data;
  const backdropFrom = hero.length > 0 ? FEATURED_HERO_TEXT_REACH : 0;
  const backdropOpacity = scrollY.interpolate({
    inputRange: [backdropFrom, backdropFrom + STATUS_BACKDROP_FADE],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  const header = (
    <View>
      {hero.length > 0 ? (
        <HomeHero
          pages={hero}
          favoriteSeriesIds={EMPTY_IDS}
          onAction={actions.run}
          trailing={<ReadTrailing glass />}
          heading={t("adafin.shell.read")}
        />
      ) : (
        <ReadTopBar />
      )}
      {offline ? (
        <View style={styles.offlineNote}>
          <TideIcon name='offline' size={16} color={tide.text2} />
          <TideText variant='secondary' color='text2' style={styles.flex}>
            {t("adafin.downloads.offline_banner")}
          </TideText>
        </View>
      ) : null}
      {loading ? (
        <>
          <HomeRowSkeleton shape='poster' />
          <HomeRowSkeleton shape='poster' />
        </>
      ) : (
        <>
          <HomeRow
            title={t("adafin.read.continue_reading")}
            cards={continueCards}
            shape='poster'
            width={CONTINUE_POSTER_WIDTH}
            first={hero.length === 0}
            onPress={(card) => {
              if (card.route) actions.open(card.route);
            }}
            onLongPress={openContinueMenu}
          />
          {offline ? null : (
            <NewChaptersSection
              groups={feed.newChapters}
              cover={cover}
              onOpen={openSeries}
            />
          )}
          {all.length > 0 ? (
            <>
              <SectionHeader
                title={t("adafin.read.all_series")}
                count={String(all.length)}
                onSeeAll={chooseSort}
                actionLabel={t(`adafin.read.sort_${sort}`)}
              />
              <SearchField value={query} onChange={setQuery} />
            </>
          ) : null}
        </>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <Animated.FlatList
        data={loading ? [] : visible}
        key={grid.columns}
        numColumns={grid.columns}
        keyExtractor={(series: LibrarySeries) => series.id}
        renderItem={renderItem}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.screen}
        // The hero draws under the status bar itself.
        contentInsetAdjustmentBehavior='never'
        keyboardDismissMode='on-drag'
        keyboardShouldPersistTaps='handled'
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              title={
                all.length === 0
                  ? t("adafin.manhwa.library_empty")
                  : t("adafin.manhwa.no_search_results")
              }
            />
          )
        }
        ListFooterComponent={
          !loading && visible.length > 0 ? <FeedEnd /> : undefined
        }
        columnWrapperStyle={grid.columns > 1 ? styles.row : undefined}
        ItemSeparatorComponent={RowGap}
        contentContainerStyle={{ paddingBottom: bottomInset }}
        initialNumToRender={grid.columns * 4}
        windowSize={7}
        refreshControl={
          <RefreshControl
            refreshing={library.isRefetching && !library.isLoading}
            onRefresh={refresh}
            tintColor={tide.text}
            colors={[tide.text]}
            progressViewOffset={insets.top}
          />
        }
      />
      <Animated.View
        pointerEvents='none'
        style={[
          styles.statusBackdrop,
          { height: insets.top, opacity: backdropOpacity },
        ]}
      />
    </View>
  );
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

function RowGap() {
  return <View style={styles.rowGap} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 6,
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: tide.bg,
  },
  offlineNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: layout.screenMargin,
    marginTop: 14,
    padding: 12,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: sizes.buttonSmallHeight + 4,
    marginHorizontal: layout.screenMargin,
    marginBottom: 16,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: tide.surface2,
  },
  searchInput: {
    flex: 1,
    color: tide.text,
    fontSize: 16,
    paddingVertical: 8,
  },
  row: { gap: layout.cardGap, paddingHorizontal: layout.screenMargin },
  rowGap: { height: 18 },
});
