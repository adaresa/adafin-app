import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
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
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/constants/Manhwa";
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
import { TabRootHeader } from "@/features/shell/TabRootHeader";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useFavorite } from "@/hooks/useFavorite";
import type { HeroModel, HomeAction } from "./cards";
import { heroLoopJump, useHeroAutoAdvance } from "./useHeroAutoAdvance";

const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

// Cast and SyncPlay (while it is on) left of the account disc.
function HomeActions() {
  return (
    <>
      {Chromecast ? (
        <HeaderDisc>
          <Chromecast.Chromecast />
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

/** A copy counts as reached within this many points of its slot. */
const AT_SLOT = 1;

export interface HomeHeroProps {
  pages: HeroModel[];
  favoriteSeriesIds: ReadonlySet<string>;
  onAction: (action: HomeAction) => void;
  /** The tab's header over the artwork; Home's by default. */
  header?: ReactNode;
}

export const HomeHero = memo(function HomeHero({
  pages,
  favoriteSeriesIds,
  onAction,
  header,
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
    [windowWidth, paged, onAction, favoriteSeriesIds, downloadChapters, t],
  );

  const keys = useMemo(() => pages.map((page) => page.key).join("|"), [pages]);
  const listRef = useRef<FlatList<HeroSlot>>(null);
  const scrollTo = useCallback(
    (slot: number, animated: boolean) =>
      listRef.current?.scrollToIndex({ index: slot, animated }),
    [],
  );
  const { index, handlers, select, looped, listKey, held } = useHeroAutoAdvance(
    {
      count: pages.length,
      pageWidth: windowWidth,
      scrollTo,
      resetKey: keys,
      loop: true,
    },
  );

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

  // Resting on a copy, the list jumps to the page it shows. The two look
  // the same and are both drawn, so nothing on screen changes.
  const jumpTo = useCallback(
    (slot: number) =>
      listRef.current?.scrollToOffset({
        offset: slot * windowWidth,
        animated: false,
      }),
    [windowWidth],
  );
  const count = pages.length;
  const fingerOn = useSharedValue(false);
  useEffect(() => {
    fingerOn.value = held;
  }, [held, fingerOn]);
  const jumping = useSharedValue(false);

  // Where the pager is, in pages: the dots follow it as the pages move, under
  // a finger or by themselves.
  const position = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    if (windowWidth <= 0) return;
    const x = event.contentOffset.x;
    const slot = x / windowWidth;
    position.value = looped ? slot - 1 : slot;
    if (!looped) return;
    const resting = Math.round(slot);
    const onSlot = Math.abs(x - resting * windowWidth) < AT_SLOT;
    const jump = onSlot ? heroLoopJump(resting, count) : null;
    if (jump === null) {
      jumping.value = false;
    } else if (!fingerOn.value && !jumping.value) {
      // Only once the finger is off: one still dragging may go on past it.
      jumping.value = true;
      runOnJS(jumpTo)(jump);
    }
  });
  const onMomentumScrollEnd: typeof handlers.onMomentumScrollEnd = (event) => {
    handlers.onMomentumScrollEnd(event);
    // A copy the scroll handler let pass, a finger still being on it then.
    if (!looped || windowWidth <= 0) return;
    const slot = Math.round(event.nativeEvent.contentOffset.x / windowWidth);
    const jump = heroLoopJump(slot, count);
    if (jump !== null) jumpTo(jump);
  };
  // A new set of pages starts at the first one, and its new list sends no
  // scroll event to say so.
  useEffect(() => {
    if (listKey) position.value = 0;
  }, [listKey, position]);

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
          {...handlers}
          onMomentumScrollEnd={onMomentumScrollEnd}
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
        {header ?? <HomeHeader overArtwork />}
      </View>
      {paged ? (
        <FeaturedHeroDots
          count={count}
          position={position}
          index={index}
          loops={looped}
          onSelect={select}
          accessibilityLabel={t("adafin.home.featured_page")}
        />
      ) : null}
    </GlassScene>
  );
});

const styles = StyleSheet.create({
  hero: { flex: 0 },
  header: { position: "absolute", top: 0, left: 0, right: 0 },
});
