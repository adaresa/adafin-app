import { useIsFocused } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type ListRenderItem,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MANHWA_LIST_WITHOUT_SEARCH,
  READ_SORT_STORAGE_KEY,
} from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import { EmptyState, FeedEnd } from "@/design/components/EmptyState";
import {
  Entrance,
  EntranceScreen,
  useFirstLoad,
} from "@/design/components/Entrance";
import { FEATURED_HERO_TEXT_REACH } from "@/design/components/FeaturedHero";
import { PosterCard } from "@/design/components/PosterCard";
import { SearchField } from "@/design/components/SearchField";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { entrance } from "@/design/motion";
import { layout, radii } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { cardsFor, type HeroModel, heroModel } from "@/features/home/cards";
import type { HomeEntry } from "@/features/home/feed";
import { HomeHero } from "@/features/home/HomeHero";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { useContinueMenu } from "@/features/home/useContinueMenu";
import { useHomeActions } from "@/features/home/useHomeActions";
import { useHomeCardContext } from "@/features/home/useHomeCardContext";
import {
  filterByTitle,
  type LibrarySeries,
} from "@/features/manhwa/api/library";
import { seriesDownloads } from "@/features/manhwa/downloads/downloadIndex";
import { offlineSeries } from "@/features/manhwa/downloads/downloads";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/features/manhwa/downloads/useDownloads";
import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import {
  AccessStateView,
  RequestErrorView,
} from "@/features/manhwa/library/StateView";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import {
  StatusBackdrop,
  TabRootHeader,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { CardModel } from "@/utils/media/cardModel";
import { fromManhwaResume, fromManhwaSeries } from "@/utils/media/fromManhwa";
import { storage } from "@/utils/mmkv";
import { useDeviceOnline } from "@/utils/network/useDeviceOnline";
import { NewChaptersSection } from "./NewChaptersSection";
import {
  readSort,
  SERIES_SORTS,
  type SeriesSort,
  sortSeries,
} from "./seriesSort";
import { useReadFeed } from "./useReadFeed";

/** The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over the page. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : FLOATING_BAR_CLEARANCE;
/** A step larger than a shelf's. */
const CONTINUE_POSTER_WIDTH = 132;

export function ReadScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access } = useManhwaContext();
  const feed = useReadFeed();
  const { library } = feed;
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const records = useDownloadRecords();
  const offline = useManhwaOffline(access);
  const online = useDeviceOnline();
  const grid = useGridLayout();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SeriesSort>(() => readSort(storage));
  const [retrying, setRetrying] = useState(false);

  const { scrollY, endGap, onScroll } = useTabRootScroll();
  const title = t("adafin.shell.read");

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
  // A library already in memory shows while the session reconnects.
  const blocked = offline
    ? offlineLibrary.length === 0
    : !library.data && (access.state !== "ready" || library.isError);
  const focused = useIsFocused();
  // The state views (offline with nothing downloaded, no access) aren't the
  // first load: the library is, once it shows.
  const firstLoad = useFirstLoad(
    !blocked && (offline || Boolean(library.data)) && focused,
  );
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
              // A poster here: "Ch. 52 · 49 pages left" is what fits under it.
              const left = card.progress?.left;
              return {
                ...card,
                id: entry.key,
                subtitle: [
                  entry.series.resume &&
                    t("adafin.reader.chapter_short", {
                      number: entry.series.resume.number,
                    }),
                  left,
                ]
                  .filter(Boolean)
                  .join(" · "),
              };
            },
            context,
          ),
    [offline, feed.continueReading, manhwaOptions, context, t],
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
        checkedButtonIndex: SERIES_SORTS.indexOf(sort),
      },
      (index) => {
        const next = index !== undefined ? SERIES_SORTS[index] : undefined;
        if (!next) return;
        setSort(next);
        storage.set(READ_SORT_STORAGE_KEY, next);
      },
    );
  }, [showActionSheetWithOptions, t, sort]);

  const retryAccess = useCallback(async () => {
    if (!session) return;
    setRetrying(true);
    try {
      await session.exchange();
    } finally {
      setRetrying(false);
    }
  }, [session]);

  const { refreshing, onRefresh } = usePullToRefresh(() =>
    offline ? retryAccess() : library.refetch(),
  );

  const renderItem = useCallback<ListRenderItem<LibrarySeries>>(
    ({ item }) => (
      <Entrance when={firstLoad} step={entrance.cardStep}>
        <PosterCard
          card={fromManhwaSeries(item, manhwaOptions(item))}
          width={grid.cellWidth}
          onPress={() => openSeries(item)}
        />
      </Entrance>
    ),
    [manhwaOptions, grid.cellWidth, openSeries, firstLoad],
  );

  const bottomInset = insets.bottom + BOTTOM_CLEARANCE + miniBars;

  if (blocked) {
    return (
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior='never'
        contentContainerStyle={styles.grow}
      >
        <TabRootHeader title={title} />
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
  const hasNewChapters = feed.newChapters.some((group) =>
    group.entries.some(({ series }) => !feed.newInSight.has(series.id)),
  );

  const header = (
    <View>
      {hero.length > 0 ? (
        <HomeHero
          scrollY={scrollY}
          pages={hero}
          favoriteSeriesIds={EMPTY_IDS}
          onAction={actions.run}
          onMenu={continueMenu}
          header={<TabRootHeader title={title} overArtwork />}
        />
      ) : (
        <TabRootHeader title={title} />
      )}
      {offline ? (
        <View style={styles.offlineNote}>
          <TideIcon name='offline' size={16} color={tide.text2} />
          <TideText variant='secondary' color='text2' style={styles.flex}>
            {online
              ? t("adafin.downloads.unavailable_banner")
              : t("adafin.downloads.offline_banner")}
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
          {continueCards.length > 0 ? (
            <Entrance when={firstLoad}>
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
            </Entrance>
          ) : null}
          {offline ? null : (
            // Always mounted, so an open See all stays open; an empty section
            // draws nothing and takes no turn.
            <Entrance when={hasNewChapters ? firstLoad : false}>
              <NewChaptersSection
                groups={feed.newChapters}
                inSight={feed.newInSight}
                cover={cover}
                onOpen={openSeries}
              />
            </Entrance>
          )}
          {all.length > 0 ? (
            <Entrance when={firstLoad}>
              <SectionHeader
                title={t("adafin.read.all_series")}
                count={String(all.length)}
                onSeeAll={chooseSort}
                actionLabel={t(`adafin.read.sort_${sort}`)}
              />
              {all.length > MANHWA_LIST_WITHOUT_SEARCH || query ? (
                <SearchField
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t("adafin.manhwa.search_placeholder")}
                  style={styles.search}
                />
              ) : null}
            </Entrance>
          ) : null}
        </>
      )}
    </View>
  );

  return (
    <EntranceScreen focused={focused}>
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
            !loading && visible.length > 0 ? (
              // Last, after the cards: a short library shows it on screen.
              <Entrance when={firstLoad}>
                <FeedEnd endGap={endGap} />
              </Entrance>
            ) : undefined
          }
          columnWrapperStyle={grid.columns > 1 ? styles.row : undefined}
          ItemSeparatorComponent={RowGap}
          contentContainerStyle={{ paddingBottom: bottomInset }}
          initialNumToRender={grid.columns * 4}
          windowSize={7}
          refreshControl={
            <PullRefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tide.text}
              colors={[tide.text]}
              progressViewOffset={insets.top}
            />
          }
        />
        <StatusBackdrop
          key={grid.columns}
          scrollY={scrollY}
          from={hero.length > 0 ? FEATURED_HERO_TEXT_REACH : 0}
        />
      </View>
    </EntranceScreen>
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
  search: { marginBottom: 16 },
  row: { gap: layout.cardGap, paddingHorizontal: layout.screenMargin },
  rowGap: { height: 18 },
});
