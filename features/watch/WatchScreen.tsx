import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { type Href, useIsFocused } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { itemRouter } from "@/components/common/TouchableItemRouter";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { EmptyState, FeedEnd } from "@/design/components/EmptyState";
import {
  Entrance,
  EntranceScreen,
  Reveal,
  useFirstLoad,
} from "@/design/components/Entrance";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, sizes } from "@/design/space";
import { cardsFor, continueCard, titleHref } from "@/features/home/cards";
import type { HomeEntry } from "@/features/home/feed";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { useHomeActions } from "@/features/home/useHomeActions";
import { useHomeCardContext } from "@/features/home/useHomeCardContext";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import {
  WATCH_FAVORITES_HREF,
  WATCH_WATCHLISTS_HREF,
} from "@/features/shell/routes";
import {
  StatusBackdrop,
  TabRootHeader,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import { posterCaption } from "@/features/watch/posterCaption";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { CardModel } from "@/utils/media/cardModel";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { useWatchData } from "./useWatchData";
import { BOTTOM_CLEARANCE, watchLibraryHref } from "./WatchLibraryScreen";

const LIBRARY_ICON: Record<string, TideIconName> = {
  music: "music",
  homevideos: "video",
  musicvideos: "music",
  playlists: "list",
};

const libraryHref = (library: BaseItemDto): Href =>
  itemRouter(library, "(libraries)") as Href;

export function WatchScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const data = useWatchData();
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const [refreshing, setRefreshing] = useState(false);
  const bottomInset = insets.bottom + BOTTOM_CLEARANCE + miniBars;
  const { scrollY, endGap, onScroll } = useTabRootScroll();

  const upNextByKey = useMemo(
    () => new Map<string, HomeEntry>(data.upNext.map((e) => [e.key, e])),
    [data.upNext],
  );
  const upNextCards = useMemo(
    () => cardsFor(data.upNext, continueCard, context),
    [data.upNext, context],
  );
  const playUpNext = useCallback(
    (card: CardModel) => {
      const entry = upNextByKey.get(card.id);
      if (entry?.source === "jellyfin") actions.play(entry.play ?? entry.item);
    },
    [upNextByKey, actions],
  );
  const openShow = useCallback(
    (card: CardModel) => {
      const entry = upNextByKey.get(card.id);
      const href = entry ? titleHref(entry) : card.route;
      if (href) actions.open(href);
    },
    [upNextByKey, actions],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await data.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [data]);

  const { chips } = data;
  const chipList: {
    key: string;
    icon: TideIconName;
    label: string;
    href: Href;
  }[] = [];
  if (chips.favorites) {
    chipList.push({
      key: "favorites",
      icon: "favorite",
      label: t("tabs.favorites"),
      href: WATCH_FAVORITES_HREF,
    });
  }
  if (chips.watchlists) {
    chipList.push({
      key: "watchlists",
      icon: "watchlist",
      label: t("watchlists.title"),
      href: WATCH_WATCHLISTS_HREF,
    });
  }
  if (chips.collections) {
    chipList.push({
      key: "collections",
      icon: "collections",
      label: t("adafin.watch.collections"),
      href: libraryHref(chips.collections),
    });
  }
  if (chips.liveTv) {
    chipList.push({
      key: "liveTv",
      icon: "liveTv",
      label: t("adafin.watch.live_tv"),
      href: libraryHref(chips.liveTv),
    });
  }

  const loadingViews =
    data.views.isPending && data.views.fetchStatus !== "idle";
  const empty = !loadingViews && data.libraries.length === 0;
  const focused = useIsFocused();
  const firstViews = useFirstLoad(!loadingViews && focused);
  const firstUpNext = useFirstLoad(!data.upNextLoading && focused);

  return (
    <EntranceScreen focused={focused}>
      <View style={styles.screen}>
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={styles.screen}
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
          <TabRootHeader title={t("adafin.shell.watch")} />
          {chipList.length > 0 ? (
            <Entrance when={firstViews}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
              >
                {chipList.map((chip) => (
                  <Chip
                    key={chip.key}
                    icon={chip.icon}
                    label={chip.label}
                    onPress={() => actions.open(chip.href)}
                  />
                ))}
              </ScrollView>
            </Entrance>
          ) : null}

          {data.upNextLoading ? (
            <HomeRowSkeleton shape='continue' />
          ) : upNextCards.length > 0 ? (
            <Entrance when={firstUpNext}>
              <HomeRow
                title={t("adafin.watch.up_next")}
                cards={upNextCards}
                shape='continue'
                width={sizes.upNextWidth}
                onPress={playUpNext}
                onLongPress={openShow}
              />
            </Entrance>
          ) : null}

          {loadingViews ? <HomeRowSkeleton shape='poster' /> : null}
          {/* Each shelf arrives when its own items do. */}
          {data.shelves.map((shelf) => {
            const cards = shelf.items
              .map((item) =>
                fromJellyfin(item, {
                  api: context.api,
                  t,
                  downloaded: context.downloadedItems.has(item.Id ?? ""),
                  caption: posterCaption(item, shelf.library.CollectionType),
                }),
              )
              .filter((card) => card !== undefined);
            // A loaded shelf with nothing in it draws nothing, and takes no turn.
            if (!shelf.loading && cards.length === 0) return null;
            return (
              <Reveal
                key={shelf.library.Id}
                ready={!shelf.loading}
                placeholder={<HomeRowSkeleton shape='poster' />}
              >
                <HomeRow
                  title={shelf.library.Name ?? ""}
                  count={
                    shelf.total !== undefined
                      ? shelf.total.toLocaleString()
                      : undefined
                  }
                  compact
                  onSeeAll={() =>
                    actions.open(watchLibraryHref(shelf.library.Id ?? ""))
                  }
                  cards={cards}
                  shape='poster'
                />
              </Reveal>
            );
          })}

          {data.otherLibraries.length > 0 ? (
            <Entrance when={firstViews}>
              <SectionHeader title={t("adafin.watch.more_libraries")} />
              <View style={styles.list}>
                {data.otherLibraries.map((library, index) => (
                  <View key={library.Id}>
                    {index > 0 ? <View style={styles.hairline} /> : null}
                    <Pressable
                      onPress={() => actions.open(libraryHref(library))}
                      style={({ pressed }) => [
                        styles.libraryRow,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole='button'
                      accessibilityLabel={library.Name ?? ""}
                    >
                      <TideIcon
                        name={
                          LIBRARY_ICON[library.CollectionType ?? ""] ?? "folder"
                        }
                        size={20}
                        color={tide.text2}
                      />
                      <TideText
                        variant='body'
                        numberOfLines={2}
                        style={styles.flex}
                      >
                        {library.Name}
                      </TideText>
                      <TideIcon
                        name='chevronRight'
                        size={14}
                        color={tide.text3}
                      />
                    </Pressable>
                  </View>
                ))}
              </View>
            </Entrance>
          ) : null}

          {empty ? (
            <EmptyState
              title={t("library.no_libraries_found")}
              action={{
                label: t("home.retry"),
                onPress: () => void refresh(),
              }}
            />
          ) : loadingViews ? null : (
            <FeedEnd endGap={endGap} />
          )}
        </Animated.ScrollView>
        <StatusBackdrop scrollY={scrollY} />
      </View>
    </EntranceScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  chips: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  list: {
    marginHorizontal: layout.screenMargin,
    borderRadius: 14,
    backgroundColor: tide.surface,
    overflow: "hidden",
  },
  libraryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.minTarget + 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pressed: { backgroundColor: tide.surface2 },
  hairline: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 46,
  },
});
