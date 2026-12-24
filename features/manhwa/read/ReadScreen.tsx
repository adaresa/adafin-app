import { useIsFocused } from "expo-router";
import { useCallback } from "react";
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
import { HomeHero } from "@/features/home/HomeHero";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { type LibrarySeries } from "@/features/manhwa/api/library";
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
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { PullRefreshControl } from "@/modules/pull-refresh";
import { useDeviceOnline } from "@/utils/network/useDeviceOnline";
import { NewChaptersSection } from "./NewChaptersSection";
import { useReadPage } from "./useReadPage";

/** The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over the page. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : FLOATING_BAR_CLEARANCE;
/** A step larger than a shelf's. */
const CONTINUE_POSTER_WIDTH = 132;

export function ReadScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const page = useReadPage();
  const { feed, library, access, offline, blocked, loading, hero } = page;
  const online = useDeviceOnline();
  const grid = useGridLayout();

  const { scrollY, endGap, onScroll } = useTabRootScroll();
  const title = t("adafin.shell.read");

  const focused = useIsFocused();
  // The state views (offline with nothing downloaded, no access) aren't the
  // first load: the library is, once it shows.
  const firstLoad = useFirstLoad(
    !blocked && (offline || Boolean(library.data)) && focused,
  );
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    offline ? page.retryAccess() : library.refetch(),
  );

  const { cardOf, openSeries } = page;
  const renderItem = useCallback<ListRenderItem<LibrarySeries>>(
    ({ item }) => (
      <Entrance when={firstLoad} step={entrance.cardStep}>
        <PosterCard
          card={cardOf(item)}
          width={grid.cellWidth}
          onPress={() => openSeries(item)}
        />
      </Entrance>
    ),
    [cardOf, grid.cellWidth, openSeries, firstLoad],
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
            onRetry={page.retryAccess}
            busy={page.retrying}
          />
        ) : access.state === "connecting" ? (
          <HomeRowSkeleton shape='poster' />
        ) : access.state !== "ready" ? (
          <AccessStateView
            access={access}
            onRetry={page.retryAccess}
            busy={page.retrying}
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

  const header = (
    <View>
      {hero.length > 0 ? (
        <HomeHero
          scrollY={scrollY}
          pages={hero}
          favoriteSeriesIds={EMPTY_IDS}
          onAction={page.actions.run}
          onMenu={page.continueMenu}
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
          {page.continueCards.length > 0 ? (
            <Entrance when={firstLoad}>
              <HomeRow
                title={t("adafin.read.continue_reading")}
                cards={page.continueCards}
                shape='poster'
                width={CONTINUE_POSTER_WIDTH}
                first={hero.length === 0}
                onPress={page.openCard}
                onLongPress={page.openContinueMenu}
              />
            </Entrance>
          ) : null}
          {offline ? null : (
            // Always mounted, so an open See all stays open; an empty section
            // draws nothing and takes no turn.
            <Entrance when={page.hasNewChapters ? firstLoad : false}>
              <NewChaptersSection
                groups={feed.newChapters}
                inSight={feed.newInSight}
                cover={page.cover}
                onOpen={openSeries}
              />
            </Entrance>
          )}
          {page.all.length > 0 ? (
            <Entrance when={firstLoad}>
              <SectionHeader
                title={t("adafin.read.all_series")}
                count={String(page.all.length)}
                onSeeAll={page.chooseSort}
                actionLabel={t(`adafin.read.sort_${page.sort}`)}
              />
              {page.searchable ? (
                <SearchField
                  value={page.query}
                  onChangeText={page.setQuery}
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
          data={loading ? [] : page.visible}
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
                  page.all.length === 0
                    ? t("adafin.manhwa.library_empty")
                    : t("adafin.manhwa.no_search_results")
                }
              />
            )
          }
          ListFooterComponent={
            !loading && page.visible.length > 0 ? (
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
