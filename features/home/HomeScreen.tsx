import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Platform,
  RefreshControl,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";
import { tide, withAlpha } from "@/design/colors";
import { EmptyState, FeedEnd } from "@/design/components/EmptyState";
import {
  FEATURED_HERO_HEIGHT,
  FEATURED_HERO_TEXT_REACH,
} from "@/design/components/FeaturedHero";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import type { CardModel } from "@/utils/media/cardModel";
import { perfHomeShown } from "@/utils/perf/startup";
import {
  cardsFor,
  continueCard,
  type HeroModel,
  heroModel,
  newCard,
  recentCard,
} from "./cards";
import type { HomeEntry } from "./feed";
import { HomeHero, HomeTopBar } from "./HomeHero";
import { HomeRow, HomeRowSkeleton } from "./HomeRow";
import { OfflineHome } from "./OfflineHome";
import { useContinueMenu } from "./useContinueMenu";
import { useHomeActions } from "./useHomeActions";
import { useHomeCardContext } from "./useHomeCardContext";
import { useHomeFeed } from "./useHomeFeed";
import { useHomeLifecycle } from "./useHomeLifecycle";
import { useSharedModels } from "./useSharedModels";

const WATCH_HREF = "/(auth)/(tabs)/(libraries)" as const;

/**
 * Room under the last row: iOS's floating tab bar draws over the page, so the
 * page clears it; Android's bar sits below the page.
 */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;
/** How far the page scrolls while the status bar's backdrop fades in. */
const STATUS_BACKDROP_FADE = 60;

/**
 * Home: the featured hero, then Continue, New for you and Recently added,
 * mixing episodes, films and chapters, and the wave at the end. Rows with
 * nothing in them are not drawn; the "Because you read / watched" row waits
 * for the Adafin server's recommendations and has no stand-in here.
 */
export function HomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  useHomeLifecycle(scrollRef);
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );

  const { isConnected, serverConnected, retryCheck } = useNetworkStatus();
  const offline = !isConnected || serverConnected === false;
  const home = useHomeFeed();
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const [refreshing, setRefreshing] = useState(false);
  const { feed } = home;
  // Performance trace: a cold start ends when the first rows are drawn.
  useEffect(() => {
    if (PERF_TRACE_ENABLED && !home.loading && !offline) {
      requestAnimationFrame(perfHomeShown);
    }
  }, [home.loading, offline]);

  // A refetch rebuilds the feed (its "new" is measured from the answers'
  // time); the models that came out the same stay the same objects, so only
  // the cards whose data changed draw again.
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

  // Continue resumes: a video plays where it was left (or on the Chromecast,
  // asked first); a chapter opens the reader at its page (the card's route).
  // A long press offers the title's page and Remove from Continue.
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
  const continueMenu = useContinueMenu({ open: actions.open, row: "continue" });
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

  const bottomInset = insets.bottom + BOTTOM_CLEARANCE;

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
    continueCards.length === 0 &&
    newCards.length === 0 &&
    recentCards.length === 0;

  // The status bar gets a backdrop once the hero has scrolled under it.
  const backdropFrom = hero.length > 0 ? FEATURED_HERO_TEXT_REACH : 0;
  const backdropOpacity = scrollY.interpolate({
    inputRange: [backdropFrom, backdropFrom + STATUS_BACKDROP_FADE],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  return (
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
          <RefreshControl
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
            pages={hero}
            favoriteSeriesIds={home.favoriteSeriesIds}
            onAction={actions.run}
          />
        ) : (
          <HomeTopBar />
        )}

        {home.loading ? (
          <>
            <HomeRowSkeleton shape='continue' />
            <HomeRowSkeleton shape='poster' />
          </>
        ) : (
          <>
            <HomeRow
              title={t("adafin.home.continue")}
              cards={continueCards}
              shape='continue'
              first={hero.length === 0}
              onPress={resume}
              onLongPress={openMenu}
            />
            <HomeRow
              title={t("adafin.home.new_for_you")}
              cards={newCards}
              shape='poster'
            />
            {/* "Because you read / watched …" goes here, fed by the
              server's recommendations (`features.recommendations`). */}
            <HomeRow
              title={t("adafin.home.recently_added")}
              cards={recentCards}
              shape='poster'
            />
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

        {home.loading || empty ? null : <FeedEnd />}
      </Animated.ScrollView>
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

/** The hero's place while Home loads: no artwork yet, the bar in place. */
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
      <HomeTopBar />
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
  statusBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: tide.bg,
  },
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
