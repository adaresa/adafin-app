import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import {
  type FlatList,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  runOnJS,
  runOnUI,
  type SharedValue,
  scrollTo as scrollOnUI,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/constants/Manhwa";
import { tide, withAlpha } from "@/design/colors";
import {
  FEATURED_HERO_HEIGHT,
  FeaturedHero,
  FeaturedHeroDots,
} from "@/design/components/FeaturedHero";
import { GlassScene } from "@/design/components/GlassScene";
import { HeaderDisc } from "@/design/components/TabHeader";
import { useTideHaptic } from "@/design/haptics";
import { chapterStatus } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { unreadChapters } from "@/features/manhwa/downloads/selection";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { PlayOnButton, usePlayOnOffered } from "@/features/remote/PlayOnButton";
import { FadingHeader, TabRootHeader } from "@/features/shell/TabRootHeader";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useFavorite } from "@/hooks/useFavorite";
import type { HeroModel, HomeAction } from "./cards";
import type { HomeEntry } from "./feed";
import { heroRest, useHeroAutoAdvance } from "./useHeroAutoAdvance";

/** How often a list that may have stopped between two pages is looked at. */
const SETTLE_CHECK_MS = 250;
/** A list that hasn't moved for this long stands still, on a slow phone too. */
const STILL_MS = 250;

// Cast and SyncPlay (while it is on) left of the account disc.
function HomeActions() {
  const playOnOffered = usePlayOnOffered();
  return (
    <>
      {playOnOffered ? (
        <HeaderDisc>
          <PlayOnButton />
        </HeaderDisc>
      ) : null}
      <SyncPlayButton disc />
    </>
  );
}

/** Home's top: the Adafin mark where other tabs have their title. */
export function HomeHeader({ overArtwork }: { overArtwork?: boolean }) {
  return <TabRootHeader actions={<HomeActions />} overArtwork={overArtwork} />;
}

function FollowButton({
  target,
  page,
}: {
  target: BaseItemDto;
  page: (secondary: HeroSecondary) => ReactNode;
}) {
  const { t } = useTranslation();
  const { isFavorite, toggleFavorite } = useFavorite(target);
  const added = useTideHaptic("done");
  const removed = useTideHaptic("select");
  return page({
    icon: isFavorite ? "check" : "add",
    accessibilityLabel: isFavorite
      ? t("adafin.home.remove_favorite")
      : t("adafin.home.add_favorite"),
    onPress: () => {
      if (isFavorite) removed();
      else added();
      toggleFavorite();
    },
    pop: true,
  });
}

type HeroSecondary = NonNullable<
  Parameters<typeof FeaturedHero>[0]["secondaryAction"]
>;

const useDownloadChapters = () => {
  const queryClient = useQueryClient();
  const { session, source, server, userId, ready } = useManhwaContext();
  const { downloadMany } = useDownloadActions();
  return useCallback(
    async (model: HeroModel) => {
      if (model.entry.source !== "manhwa" || !ready) return;
      const { series } = model.entry;
      const chapters = await queryClient.fetchQuery({
        queryKey: manhwaQueryKeys.chapters(server, userId, series.id),
        queryFn: ({ signal }) =>
          source!.fetchChapters(session!, series.id, signal),
      });
      const fresh = chapters.filter(
        (chapter) => chapterStatus(chapter, series.newChapters) === "new",
      );
      const todo =
        fresh.length > 0
          ? fresh
          : unreadChapters(
              chapters,
              (chapter) =>
                chapterStatus(chapter, series.newChapters) === "read",
              { limit: MANHWA_DOWNLOAD_NEXT_COUNT },
            );
      await downloadMany(
        { id: series.id, title: series.title, coverUrl: series.coverUrl },
        todo,
      );
    },
    [queryClient, session, source, server, userId, ready, downloadMany],
  );
};

/** One slot of the hero's list: a page, or a copy of one at either end of a looping list. */
interface HeroSlot {
  model: HeroModel;
  key: string;
  copy: boolean;
}

export interface HomeHeroProps {
  pages: HeroModel[];
  favoriteSeriesIds: ReadonlySet<string>;
  onAction: (action: HomeAction) => void;
  /** The Continue card's menu, for a title that stands here instead of there. */
  onMenu?: (entry: HomeEntry, title: string, stays?: boolean) => void;
  /** The tab's header over the artwork; Home's by default. */
  header?: ReactNode;
  /** How far the page has scrolled: the header fades out before it meets the clock. */
  scrollY: SharedValue<number>;
}

export const HomeHero = memo(function HomeHero({
  pages,
  favoriteSeriesIds,
  onAction,
  onMenu,
  header,
  scrollY,
}: HomeHeroProps) {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const downloadChapters = useDownloadChapters();
  const paged = pages.length > 1;

  const renderPage = useCallback(
    ({ item: { model, copy } }: { item: HeroSlot }) => {
      const hero = (secondaryAction?: HeroSecondary) => (
        <View
          style={{ width: windowWidth }}
          // A copy shows a page that a screen reader already reads.
          accessibilityElementsHidden={copy}
          importantForAccessibility={copy ? "no-hide-descendants" : "auto"}
        >
          <FeaturedHero
            image={model.image}
            eyebrow={model.eyebrow}
            title={model.title}
            kind={model.kind}
            meta={model.meta}
            action={{
              label: model.action.label,
              icon: model.action.icon,
              onPress: () => onAction(model.action.run),
            }}
            secondaryAction={secondaryAction}
            onPress={
              model.open
                ? () => onAction({ kind: "open", href: model.open! })
                : undefined
            }
            onLongPress={
              onMenu && model.continuing
                ? () =>
                    onMenu(
                      model.continuing!,
                      model.title,
                      // New for another reason, it stands here all the same.
                      model.continuing!.key !== model.entry.key,
                    )
                : undefined
            }
            paged={paged}
          />
        </View>
      );
      const { entry } = model;
      if (entry.source === "manhwa") {
        return hero({
          icon: "download",
          accessibilityLabel:
            entry.series.newChapters.length > 0
              ? t("adafin.home.download_new_chapters")
              : t("adafin.home.download_next_chapters"),
          onPress: () => void downloadChapters(model),
        });
      }
      const { item } = entry;
      const seriesId =
        item.Type === "Series" ? item.Id : (item.SeriesId ?? undefined);
      const target: BaseItemDto | undefined =
        item.Type === "Movie"
          ? item
          : seriesId
            ? {
                Id: seriesId,
                Type: "Series",
                UserData: {
                  IsFavorite: favoriteSeriesIds.has(seriesId),
                  Key: seriesId,
                  ItemId: seriesId,
                },
              }
            : undefined;
      return target ? <FollowButton target={target} page={hero} /> : hero();
    },
    [
      windowWidth,
      paged,
      onAction,
      onMenu,
      favoriteSeriesIds,
      downloadChapters,
      t,
    ],
  );

  const keys = useMemo(() => pages.map((page) => page.key).join("|"), [pages]);
  const listRef = useAnimatedRef<FlatList<HeroSlot>>();
  const scrollTo = useCallback(
    (slot: number, animated: boolean) =>
      listRef.current?.scrollToIndex({ index: slot, animated }),
    [],
  );
  // The moves made from code so far, as the UI thread last saw them.
  const moves = useSharedValue(0);
  const onMove = useCallback(
    (move: number) => {
      moves.value = move;
    },
    [moves],
  );
  // The list's own state, as the UI thread has it: a jump off a copy is
  // decided and made there, in the frame the list comes to rest, so a new
  // drag or a slide still running can never meet a jump sent from JS late.
  const offset = useSharedValue(0);
  const dragging = useSharedValue(false);
  const sliding = useSharedValue(false);
  const loopedNow = useSharedValue(false);
  const movedAt = useSharedValue(0);
  const count = pages.length;

  // Android says a slide has ended when a new one replaces it, and on a slow
  // phone while it still runs; a touch that only catches a slide stops it
  // without a word. So a list between two pages is moved on only once it has
  // stood still for a while: any sooner would pull a swipe back.
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropSettle = useCallback(() => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }, []);
  useEffect(() => dropSettle, [dropSettle]);
  const standsStillRef = useRef<() => void>(() => {});
  const settleSoon = useCallback(() => {
    dropSettle();
    settleTimer.current = setTimeout(
      () => standsStillRef.current(),
      SETTLE_CHECK_MS,
    );
  }, [dropSettle]);

  /** Takes a list resting on a copy on to the page it shows; where it rests. */
  const restOffCopy = (x: number): number => {
    "worklet";
    const todo = heroRest(x, windowWidth, count, loopedNow.value);
    if (todo === null) return x;
    if (todo.slide !== null) {
      runOnJS(settleSoon)();
      return x;
    }
    if (todo.jump === null) return x;
    scrollOnUI(listRef, todo.jump, 0, false);
    offset.value = todo.jump;
    return todo.jump;
  };

  const settledRef = useRef<(x: number, move: number) => void>(() => {});
  const settled = useCallback(
    (x: number, move: number) => settledRef.current(x, move),
    [],
  );
  // A drag ended and nothing followed: check on the UI thread that the list
  // still rests, then take it off a copy.
  const rest = (move: number) =>
    runOnUI((seen: number) => {
      "worklet";
      if (dragging.value || sliding.value) return;
      runOnJS(settled)(restOffCopy(offset.value), seen);
    })(move);

  standsStillRef.current = () =>
    runOnUI(() => {
      "worklet";
      // A drag's end looks again. Not scrolled yet: `offset` doesn't know
      // where the list starts.
      if (dragging.value || movedAt.value === 0) return;
      if (Date.now() - movedAt.value < STILL_MS) {
        runOnJS(settleSoon)();
        return;
      }
      const todo = heroRest(offset.value, windowWidth, count, loopedNow.value);
      if (todo === null) return;
      sliding.value = false;
      const { jump, slide } = todo;
      if (jump !== null) {
        scrollOnUI(listRef, jump, 0, false);
        offset.value = jump;
      }
      if (slide !== null) scrollOnUI(listRef, slide, 0, true);
      runOnJS(settled)(slide ?? offset.value, moves.value);
    })();

  const { index, handlers, scroll, select, looped, listKey } =
    useHeroAutoAdvance({
      count,
      pageWidth: windowWidth,
      scrollTo,
      onMove,
      rest,
      resetKey: keys,
      loop: true,
    });
  settledRef.current = scroll.settled;
  useEffect(() => {
    loopedNow.value = looped;
  }, [looped, loopedNow]);

  const slots = useMemo((): HeroSlot[] => {
    const own = pages.map((model) => ({ model, key: model.key, copy: false }));
    if (!looped) return own;
    return [
      { model: pages[pages.length - 1], key: "copy:last", copy: true },
      ...own,
      { model: pages[0], key: "copy:first", copy: true },
    ];
  }, [pages, looped]);
  const firstSlot = looped ? 1 : 0;

  // Where the pager is, in pages: the dots follow it as the pages move, under
  // a finger or by themselves. Drags and momentum go to the hook for the
  // index and the holds.
  const position = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      offset.value = event.contentOffset.x;
      movedAt.value = Date.now();
      if (windowWidth <= 0) return;
      const slot = event.contentOffset.x / windowWidth;
      position.value = looped ? slot - 1 : slot;
    },
    onBeginDrag: () => {
      dragging.value = true;
      sliding.value = false;
      runOnJS(scroll.began)();
    },
    onEndDrag: (event) => {
      dragging.value = false;
      runOnJS(scroll.ended)(event.contentOffset.x, moves.value);
    },
    onMomentumBegin: () => {
      sliding.value = true;
      runOnJS(scroll.momentumBegan)();
    },
    onMomentumEnd: (event) => {
      sliding.value = false;
      // A finger that caught the slide carries on from here instead.
      const x = dragging.value
        ? event.contentOffset.x
        : restOffCopy(event.contentOffset.x);
      runOnJS(scroll.settled)(x, moves.value);
    },
  });
  // A new set of pages starts at the first one, and its new list sends no
  // scroll event to say so.
  useEffect(() => {
    if (!listKey) return;
    position.value = 0;
    movedAt.value = 0;
  }, [listKey, position, movedAt]);

  return (
    // The pages are the backdrop of one glass scene, and the header and the
    // dots sit over it: they stay put while the pages slide under them, and
    // the header's discs blur whichever artwork is behind them on Android too.
    <GlassScene
      style={[styles.hero, { height: FEATURED_HERO_HEIGHT + insets.top }]}
      backdrop={
        <Animated.FlatList
          ref={listRef}
          // A new set of pages, or the loop turning on or off, starts at the
          // first page.
          key={listKey}
          data={slots}
          onTouchStart={() => {
            dropSettle();
            handlers.onTouchStart();
          }}
          onTouchEnd={() => {
            settleSoon();
            handlers.onTouchEnd();
          }}
          onTouchCancel={() => {
            settleSoon();
            handlers.onTouchCancel();
          }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyExtractor={(slot) => slot.key}
          renderItem={renderPage}
          horizontal
          pagingEnabled
          initialScrollIndex={firstSlot}
          // A looping list never meets an end a finger could pull past.
          bounces={!looped}
          overScrollMode={looped ? "never" : "auto"}
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, at) => ({
            length: windowWidth,
            offset: windowWidth * at,
            index: at,
          })}
          initialNumToRender={slots.length}
          // Every slot stays drawn, so a copy and the page it shows look the
          // same when the list jumps between them. Six at most.
          windowSize={slots.length * 2 + 1}
          accessibilityLabel={t("adafin.home.featured")}
        />
      }
    >
      <View style={styles.header} pointerEvents='box-none'>
        <FadingHeader scrollY={scrollY}>
          {header ?? <HomeHeader overArtwork />}
        </FadingHeader>
      </View>
      {paged ? (
        <FeaturedHeroDots
          count={count}
          position={position}
          index={index}
          loops={looped}
          // A screen reader steps round too, though the pages don't loop then.
          wraps
          onSelect={select}
          accessibilityLabel={t("adafin.home.featured_page")}
        />
      ) : null}
    </GlassScene>
  );
});

/** The hero's place while Home loads, with the header over it. */
export function HomeHeroSkeleton() {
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
  hero: { flex: 0 },
  header: { position: "absolute", top: 0, left: 0, right: 0 },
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
