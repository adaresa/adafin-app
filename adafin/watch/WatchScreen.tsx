import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { Chip } from "@/adafin/design/components/Chip";
import { EmptyState, FeedEnd } from "@/adafin/design/components/EmptyState";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { hairline, layout, sizes } from "@/adafin/design/space";
import { cardsFor, continueCard, titleHref } from "@/adafin/home/cards";
import type { HomeEntry } from "@/adafin/home/feed";
import { HomeRow, HomeRowSkeleton } from "@/adafin/home/HomeRow";
import { useHomeActions } from "@/adafin/home/useHomeActions";
import { useHomeCardContext } from "@/adafin/home/useHomeCardContext";
import type { CardModel } from "@/adafin/media/cardModel";
import { fromJellyfin } from "@/adafin/media/fromJellyfin";
import {
  WATCH_FAVORITES_HREF,
  WATCH_WATCHLISTS_HREF,
} from "@/adafin/shell/routes";
import { itemRouter } from "@/components/common/TouchableItemRouter";
import { useWatchData } from "./useWatchData";
import { watchLibraryHref } from "./WatchLibraryScreen";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

/** A library's glyph in the More libraries list. */
const LIBRARY_ICON: Record<string, TideIconName> = {
  music: "music",
  homevideos: "video",
  musicvideos: "music",
  playlists: "list",
};

/** Where a library opens: upstream's own routes (music, the library page). */
const libraryHref = (library: BaseItemDto): Href =>
  itemRouter(library, "(libraries)") as Href;

/**
 * The Watch tab (M10, design brief §2, Direction A): the chips for
 * Favorites, Watchlists, Collections and Live TV (only those the server has),
 * Up next, a shelf per Movies and Shows library, then the other libraries. A
 * shelf's arrow opens that library as a full grid with upstream's sorting and
 * filtering (`WatchLibraryScreen`).
 */
export function WatchScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const data = useWatchData();
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const [refreshing, setRefreshing] = useState(false);
  const bottomInset = insets.bottom + BOTTOM_CLEARANCE;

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

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior='automatic'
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
        />
      }
    >
      {chipList.length > 0 ? (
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
      ) : null}

      {data.upNextLoading ? (
        <HomeRowSkeleton shape='continue' />
      ) : (
        <HomeRow
          title={t("adafin.watch.up_next")}
          cards={upNextCards}
          shape='continue'
          width={sizes.upNextWidth}
          onPress={playUpNext}
          onLongPress={openShow}
        />
      )}

      {loadingViews ? <HomeRowSkeleton shape='poster' /> : null}
      {data.shelves.map((shelf) =>
        shelf.loading ? (
          <HomeRowSkeleton key={shelf.library.Id} shape='poster' />
        ) : (
          <HomeRow
            key={shelf.library.Id}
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
            cards={shelf.items
              .map((item) =>
                fromJellyfin(item, {
                  api: context.api,
                  t,
                  downloaded: context.downloadedItems.has(item.Id ?? ""),
                }),
              )
              .filter((card) => card !== undefined)}
            shape='poster'
          />
        ),
      )}

      {data.otherLibraries.length > 0 ? (
        <View>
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
                  <TideIcon name='chevronRight' size={14} color={tide.text3} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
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
        <FeedEnd />
      )}
    </ScrollView>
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
