import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";
import { tide, withAlpha } from "@/design/colors";
import { EmptyState, FeedEnd } from "@/design/components/EmptyState";
import {
  Entrance,
  EntranceScreen,
  useFirstLoad,
} from "@/design/components/Entrance";
import {
  FEATURED_HERO_HEIGHT,
  FEATURED_HERO_TEXT_REACH,
} from "@/design/components/FeaturedHero";
import { usePlayElsewhere } from "@/features/remote/usePlayElsewhere";
import { SEARCH_REQUESTS_HREF } from "@/features/search/routes";
import { useComingUp } from "@/features/search/useComingUp";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import { WATCH_HREF } from "@/features/shell/routes";
import {
  StatusBackdrop,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { CardModel } from "@/utils/media/cardModel";
import { perfHomeShown } from "@/utils/perf/startup";
import { ComingUpLine } from "./ComingUpLine";
import {
  cardsFor,
  continueCard,
  type HeroModel,
  heroModel,
  newCard,
  recentCard,
} from "./cards";
import { type HomeEntry, layOutFeed } from "./feed";
import { HomeHeader, HomeHero } from "./HomeHero";
import { HomeRow, HomeRowSkeleton } from "./HomeRow";
import { OfflineHome } from "./OfflineHome";
import { useContinueMenu } from "./useContinueMenu";
import { useHomeActions } from "./useHomeActions";
import { useHomeCardContext } from "./useHomeCardContext";
import { useHomeFeed } from "./useHomeFeed";
import { useHomeLifecycle } from "./useHomeLifecycle";
import { useSharedModels } from "./useSharedModels";

// The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over the page.
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : FLOATING_BAR_CLEARANCE;

export function HomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const scrollRef = useRef<ScrollViewInstance>(null);
  useHomeLifecycle(scrollRef);
  const { scrollY, endGap, onScroll } = useTabRootScroll();

  const { isConnected, serverConnected, retryCheck } = useNetworkStatus();
  const offline = !isConnected || serverConnected === false;
  const home = useHomeFeed();
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const [refreshing, setRefreshing] = useState(false);
  const feed = useMemo(() => layOutFeed(home.feed), [home.feed]);
  const comingUp = useComingUp(!home.loading && !offline);
  const openRequests = useCallback(
    () => actions.open(SEARCH_REQUESTS_HREF),
    [actions],
  );
  const focused = useIsFocused();
  const firstLoad = useFirstLoad(!home.loading && focused);
  useEffect(() => {
    if (PERF_TRACE_ENABLED && !home.loading && !offline) {
      requestAnimationFrame(perfHomeShown);
    }
  }, [home.loading, offline]);

  // Unchanged models stay the same objects across a refetch, so only the
  // changed cards draw again.
  const hero = useSharedModels(
    useMemo(
      () =>
        feed.hero
          .map((entry) => heroModel(entry, context))
          .filter((model): model is HeroModel => model !== undefined),
      [feed.hero, context],
    ),
  );
  const continueCards = useSharedModels(
    useMemo(
      () => cardsFor(feed.continue, continueCard, context),
      [feed.continue, context],
    ),
  );
  const newCards = useSharedModels(
    useMemo(
      () => cardsFor(feed.newForYou, newCard, context),
      [feed.newForYou, context],
    ),
  );
  const recentCards = useSharedModels(
    useMemo(
      () => cardsFor(feed.recentlyAdded, recentCard, context),
      [feed.recentlyAdded, context],
    ),
  );
  // Read at the tap, so the row's handlers outlive a refetch.
  const continueByKey = useRef(new Map<string, HomeEntry>());
  useEffect(() => {
    continueByKey.current = new Map(feed.continue.map((e) => [e.key, e]));
  }, [feed.continue]);

  const resume = useCallback(
    (card: CardModel) => {
      const entry = continueByKey.current.get(card.id);
      if (entry?.source === "jellyfin") {
        actions.play(entry.play ?? entry.item);
      } else if (card.route) {
        actions.open(card.route);
      }
    },
    [actions],
  );
  const playElsewhere = usePlayElsewhere(actions.play);
  const continueMenu = useContinueMenu({
    open: actions.open,
    row: "continue",
    playElsewhere,
  });
  const openMenu = useCallback(
    (card: CardModel) => {
      const entry = continueByKey.current.get(card.id);
      if (entry) continueMenu(entry, card.title);
      else if (card.route) actions.open(card.route);
    },
    [continueMenu, actions],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (offline) await retryCheck();
      else await home.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [offline, retryCheck, home]);

  const bottomInset = insets.bottom + BOTTOM_CLEARANCE + miniBars;

  if (offline) {
    return (
      <OfflineHome
        context={context}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        bottomInset={bottomInset}
      />
    );
  }

  const empty =
    !home.loading &&
    hero.length === 0 &&
    continueCards.length === 0 &&
    newCards.length === 0 &&
    recentCards.length === 0;

  return (
    <EntranceScreen focused={focused}>
      <View style={styles.screen}>
        <Animated.ScrollView
          ref={scrollRef as never}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={styles.screen}
          // The hero draws under the status bar itself.
          contentInsetAdjustmentBehavior='never'
          contentContainerStyle={[
            { paddingBottom: bottomInset },
            empty && styles.grow,
          ]}
          refreshControl={
            <PullRefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={tide.text}
              colors={[tide.text]}
              progressViewOffset={insets.top}
            />
          }
        >
          {home.loading ? (
            <HeroSkeleton />
          ) : hero.length > 0 ? (
            <HomeHero
              scrollY={scrollY}
              pages={hero}
              favoriteSeriesIds={home.favoriteSeriesIds}
              onAction={actions.run}
              onMenu={continueMenu}
            />
          ) : (
            <HomeHeader />
          )}

          {home.loading ? (
            <>
              <HomeRowSkeleton shape='continue' />
              <HomeRowSkeleton shape='poster' />
            </>
          ) : (
            <>
              {/* An empty row takes no place in the stagger; a row that fills
                  later just appears. */}
              {continueCards.length > 0 ? (
                <Entrance when={firstLoad}>
                  <HomeRow
                    title={t("adafin.home.continue")}
                    cards={continueCards}
                    shape='continue'
                    first={hero.length === 0}
                    onPress={resume}
                    onLongPress={openMenu}
                  />
                </Entrance>
              ) : null}
              <ComingUpLine titles={comingUp} onPress={openRequests} />
              {newCards.length > 0 ? (
                <Entrance when={firstLoad}>
                  <HomeRow
                    title={t("adafin.home.new_for_you")}
                    cards={newCards}
                    shape='poster'
                  />
                </Entrance>
              ) : null}
              {recentCards.length > 0 ? (
                <Entrance when={firstLoad}>
                  <HomeRow
                    title={t("adafin.home.recently_added")}
                    cards={recentCards}
                    shape='poster'
                  />
                </Entrance>
              ) : null}
            </>
          )}

          {empty && home.error ? (
            <EmptyState
              title={t("home.oops")}
              message={t("home.error_message")}
              action={{
                label: t("home.retry"),
                onPress: () => void refresh(),
              }}
            />
          ) : empty ? (
            <EmptyState
              title={t("adafin.home.empty_title")}
              message={t("adafin.home.empty_message")}
              action={{
                label: t("adafin.home.empty_action"),
                onPress: () => actions.open(WATCH_HREF),
              }}
            />
          ) : null}

          {home.loading || empty ? null : (
            <FeedEnd
              endGap={endGap}
              action={{
                label: t("adafin.home.empty_action"),
                onPress: () => actions.open(WATCH_HREF),
              }}
            />
          )}
        </Animated.ScrollView>
        <StatusBackdrop
          scrollY={scrollY}
          from={hero.length > 0 ? FEATURED_HERO_TEXT_REACH : 0}
        />
      </View>
    </EntranceScreen>
  );
}

function HeroSkeleton() {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{ height: FEATURED_HERO_HEIGHT + insets.top }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <LinearGradient
        colors={[tide.surface, withAlpha(tide.bg, 0.6), tide.bg]}
        locations={[0, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      <HomeHeader />
      <View style={styles.heroLines}>
        <View style={[styles.line, { width: 90 }]} />
        <View style={[styles.line, styles.title]} />
        <View style={[styles.line, { width: 180 }]} />
        <View style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  grow: { flexGrow: 1 },
  heroLines: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 22,
    gap: 12,
  },
  line: { height: 12, borderRadius: 4, backgroundColor: tide.surface2 },
  title: { height: 34, width: "70%" },
  button: {
    marginTop: 10,
    height: 50,
    borderRadius: 25,
    backgroundColor: tide.surface2,
  },
});
