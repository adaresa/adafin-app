import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, TVFocusGuideView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { Loader } from "@/components/Loader";
import { TVFocusablePoster } from "@/components/tv";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import type { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import type useRouter from "@/hooks/useAppRouter";
import type { TVLibrarySheetGroup } from "@/utils/atoms/tvLibrarySheet";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { ALL_OPTION } from "./library/librarySheet";
import type { LibraryTab } from "./library/libraryTabs";
import { OUTGOING_LIST_OPACITY } from "./library/useLibraryItems";
import type { TVSheetKind } from "./library/useTVLibrarySheets";
import { TVLibraryTabs } from "./TVLibraryTabs";
import {
  TVLibraryToolbar,
  type TVLibraryToolbarAction,
} from "./TVLibraryToolbar";

const TV_ITEM_GAP = 20;
const TV_HORIZONTAL_PADDING = 60;
const TV_PLAYLIST_SQUARE_SIZE = 180;

/**
 * One poster of the TV library grid. A playlist listed under a library holds
 * its videos, so it opens as a grid of its own, drawn as a square.
 */
export const renderTVLibraryItem = (
  item: BaseItemDto,
  {
    api,
    router,
    showItemActions,
    typography,
    posterSizes,
  }: {
    api: Api | null;
    router: ReturnType<typeof useRouter>;
    showItemActions: (item: BaseItemDto) => void;
    typography: ReturnType<typeof useScaledTVTypography>;
    posterSizes: ReturnType<typeof useScaledTVPosterSizes>;
  },
) => {
  const handlePress = () => {
    if (item.Type === "Playlist") {
      router.push({
        pathname: "/(auth)/(tabs)/(libraries)/[libraryId]",
        params: { libraryId: item.Id! },
      });
      return;
    }
    const navTarget = getItemNavigation(item, "(libraries)");
    router.push(navTarget as any);
  };

  if (item.Type === "Playlist") {
    const playlistImageUrl = getItemImageUrl(api, item, "primary", {
      width: TV_PLAYLIST_SQUARE_SIZE,
    });

    return (
      <View
        key={item.Id}
        style={{
          width: TV_PLAYLIST_SQUARE_SIZE,
          alignItems: "center",
        }}
      >
        <TVFocusablePoster
          onPress={handlePress}
          onLongPress={() => showItemActions(item)}
        >
          <View
            style={{
              width: TV_PLAYLIST_SQUARE_SIZE,
              aspectRatio: 1,
              borderRadius: 16,
              overflow: "hidden",
              backgroundColor: "#1a1a1a",
            }}
          >
            <Image
              source={playlistImageUrl ? { uri: playlistImageUrl } : null}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
              cachePolicy='memory-disk'
            />
          </View>
        </TVFocusablePoster>
        <View style={{ marginTop: 12, alignItems: "center" }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: typography.callout,
              color: "#FFFFFF",
              textAlign: "center",
            }}
          >
            {item.Name}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <TVPosterCard
      key={item.Id}
      item={item}
      orientation='vertical'
      onPress={handlePress}
      onLongPress={() => showItemActions(item)}
      width={posterSizes.poster}
    />
  );
};

/**
 * The toolbar's buttons. A show library gets Upcoming and is never
 * queueable, so the row stays five buttons wide at most.
 */
const toolbarActions = ({
  t,
  canQueue,
  isEmpty,
  playAll,
  shuffle,
  showUpcoming,
  openUpcoming,
  canJumpToLetter,
  activeFilterCount,
  showTVSheet,
}: {
  t: TFunction;
  canQueue: boolean;
  isEmpty: boolean;
  playAll: () => void;
  shuffle: () => void;
  showUpcoming: boolean;
  openUpcoming: () => void;
  canJumpToLetter: boolean;
  activeFilterCount: number;
  showTVSheet: (kind: TVSheetKind) => void;
}): TVLibraryToolbarAction[] => [
  ...(canQueue
    ? [
        {
          key: "play",
          icon: "play" as const,
          label: t("library.play_all"),
          onPress: playAll,
          disabled: isEmpty,
        },
        {
          key: "shuffle",
          icon: "shuffle" as const,
          label: t("player.shuffle"),
          onPress: shuffle,
          disabled: isEmpty,
        },
      ]
    : []),
  ...(showUpcoming
    ? [
        {
          key: "upcoming",
          icon: "calendar-outline" as const,
          label: t("upcoming.title"),
          onPress: openUpcoming,
        },
      ]
    : []),
  ...(canJumpToLetter
    ? [
        {
          key: "letters",
          icon: "text" as const,
          label: t("library.letters"),
          onPress: () => showTVSheet("letters"),
        },
      ]
    : []),
  {
    key: "sort",
    icon: "swap-vertical" as const,
    label: t("library.sort"),
    onPress: () => showTVSheet("sort"),
  },
  {
    key: "filters",
    icon: "funnel-outline" as const,
    label:
      activeFilterCount > 0
        ? t("library.filters.title_count", { count: activeFilterCount })
        : t("library.filters.title"),
    onPress: () => showTVSheet("filters"),
  },
];

interface Props {
  title: string;
  tabs: LibraryTab[];
  activeTab: LibraryTab;
  onSelectTab: (tab: LibraryTab) => void;
  hasTabs: boolean;
  hasFilterBar: boolean;
  tvFilterGroups: TVLibrarySheetGroup[];
  tvFocusRequest: { key: TVSheetKind } | null;
  showTVSheet: (kind: TVSheetKind) => void;
  canQueue: boolean;
  isEmpty: boolean;
  playAll: () => void;
  shuffle: () => void;
  showUpcoming: boolean;
  openUpcoming: () => void;
  canJumpToLetter: boolean;
  items: BaseItemDto[];
  renderItem: (item: BaseItemDto) => ReactNode;
  isLoading: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  isJumpLanding: boolean;
}

/** The TV library: one toolbar row, then the posters. */
export const TVLibraryView = ({
  title,
  tabs,
  activeTab,
  onSelectTab,
  hasTabs,
  hasFilterBar,
  tvFilterGroups,
  tvFocusRequest,
  showTVSheet,
  canQueue,
  isEmpty,
  playAll,
  shuffle,
  showUpcoming,
  openUpcoming,
  canJumpToLetter,
  items,
  renderItem,
  isLoading,
  isFetching,
  hasNextPage,
  fetchNextPage,
  isJumpLanding,
}: Props) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const typography = useScaledTVTypography();

  const tvActiveFilters = tvFilterGroups.filter((group) =>
    group.options.some(
      (option) => option.selected && option.value !== ALL_OPTION,
    ),
  );
  const tvActions = toolbarActions({
    t,
    canQueue,
    isEmpty,
    playAll,
    shuffle,
    showUpcoming,
    openUpcoming,
    canJumpToLetter,
    activeFilterCount: tvActiveFilters.length,
    showTVSheet,
  });

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingTop: insets.top + 100,
        paddingBottom: insets.bottom + 60,
        paddingHorizontal: insets.left + TV_HORIZONTAL_PADDING,
      }}
      onScroll={({ nativeEvent }) => {
        const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
        const isNearBottom =
          layoutMeasurement.height + contentOffset.y >=
          contentSize.height - 500;
        if (isNearBottom && hasNextPage && !isFetching) {
          fetchNextPage();
        }
      }}
      scrollEventThrottle={400}
    >
      <TVLibraryToolbar
        title={title}
        tabs={
          hasTabs ? (
            <TVLibraryTabs
              tabs={tabs}
              activeTab={activeTab}
              onSelect={onSelectTab}
            />
          ) : undefined
        }
        actions={tvActions}
        actionsHidden={!hasFilterBar}
        focusRequest={tvFocusRequest}
        summary={tvActiveFilters
          .map((group) => `${group.label}: ${group.summary}`)
          .join("  ·  ")}
      />

      {isLoading ? null : items.length === 0 ? (
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            paddingTop: 100,
          }}
        >
          <Text style={{ fontSize: typography.body, color: "#737373" }}>
            {t("library.no_results")}
          </Text>
        </View>
      ) : (
        // As wide as the page: tvOS only moves the focus straight ahead, and
        // a short grid is narrower than the toolbar. Left and right are
        // trapped: from the end of a grid narrower than the tab bar, Android's
        // focus search would leave it for the outermost tab.
        <TVFocusGuideView
          autoFocus
          trapFocusLeft
          trapFocusRight
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: TV_ITEM_GAP,
            opacity: isJumpLanding ? OUTGOING_LIST_OPACITY : 1,
          }}
        >
          {items.map((item) => renderItem(item))}
        </TVFocusGuideView>
      )}

      {isFetching && (
        <View style={{ paddingVertical: 20 }}>
          <Loader />
        </View>
      )}
    </ScrollView>
  );
};
