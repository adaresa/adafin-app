import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { useTVFirstCard } from "@/components/tv/hooks/useTVFirstCard";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVGrid, TVPage, useTVGridCards } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { apiAtom } from "@/utils/atoms/api";
import type { TVLibrarySheetGroup } from "@/utils/atoms/tvLibrarySheet";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { scaleSize } from "@/utils/scaleSize";
import { ALL_OPTION } from "./library/librarySheet";
import { LIBRARY_TAB_LABEL_KEYS, type LibraryTab } from "./library/libraryTabs";
import { OUTGOING_LIST_OPACITY } from "./library/useLibraryItems";
import type { TVSheetKind } from "./library/useTVLibrarySheets";
import {
  TVLibraryToolbar,
  type TVLibraryToolbarAction,
} from "./TVLibraryToolbar";

interface CardProps {
  item: BaseItemDto;
  width: number;
  onPress: (item: BaseItemDto) => void;
  onLongPress: (item: BaseItemDto) => void;
  refSetter?: (view: ViewInstance | null) => void;
}

/** A playlist's own picture is a square. */
const TVPlaylistCard = memo(function TVPlaylistCard({
  item,
  width,
  onPress,
  onLongPress,
  refSetter,
}: CardProps) {
  const api = useAtomValue(apiAtom);
  const uri = getItemImageUrl(api, item, "primary", { width });
  return (
    <View style={[styles.playlist, { width }]}>
      <TVArtworkButton
        width={width}
        aspectRatio={1}
        refSetter={refSetter}
        onPress={() => onPress(item)}
        onLongPress={() => onLongPress(item)}
        accessibilityLabel={item.Name ?? undefined}
      >
        <Image
          source={uri ? { uri } : null}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          cachePolicy='memory-disk'
        />
      </TVArtworkButton>
      <TVText variant='caption' numberOfLines={1}>
        {item.Name}
      </TVText>
    </View>
  );
});

interface Props {
  title: string;
  tabs: LibraryTab[];
  activeTab: LibraryTab;
  onSelectTab: (tab: LibraryTab) => void;
  hasTabs: boolean;
  hasFilterBar: boolean;
  tvFilterGroups: TVLibrarySheetGroup[];
  showTVSheet: (kind: TVSheetKind) => void;
  canQueue: boolean;
  /** A playlist is there to be played; a library's films are there to choose from. */
  isPlaylist: boolean;
  isEmpty: boolean;
  playAll: () => void;
  shuffle: () => void;
  showUpcoming: boolean;
  openUpcoming: () => void;
  canJumpToLetter: boolean;
  items: BaseItemDto[];
  isLoading: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  isJumpLanding: boolean;
}

export const TVLibraryView = ({
  title,
  tabs,
  activeTab,
  onSelectTab,
  hasTabs,
  hasFilterBar,
  tvFilterGroups,
  showTVSheet,
  canQueue,
  isPlaylist,
  isEmpty,
  playAll,
  shuffle,
  showUpcoming,
  openUpcoming,
  canJumpToLetter,
  items,
  isLoading,
  isFetching,
  hasNextPage,
  fetchNextPage,
  isJumpLanding,
}: Props) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { columns, width } = useTVGridCards();
  const { showItemActions } = useTVItemActionModal();
  const { showOptions } = useTVOptionModal();

  const open = useCallback(
    (item: BaseItemDto) =>
      // A playlist under a library holds its videos, so it opens as a grid.
      item.Type === "Playlist"
        ? router.push({
            pathname: "/(auth)/(tabs)/(libraries)/[libraryId]",
            params: { libraryId: item.Id! },
          })
        : router.push(getItemNavigation(item, "(libraries)") as any),
    [router],
  );

  // A playlist opens on its Play button.
  const setFirstCard = useTVFirstCard(items.length > 0 && !isPlaylist);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching) fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  const activeFilters = tvFilterGroups.filter((group) =>
    group.options.some(
      (option) => option.selected && option.value !== ALL_OPTION,
    ),
  );

  const playActions: TVLibraryToolbarAction[] = [
    {
      key: "play",
      icon: "play",
      label: t("library.play_all"),
      look: "primary",
      onPress: playAll,
      disabled: isEmpty,
    },
    {
      key: "shuffle",
      icon: "shuffle",
      label: t("player.shuffle"),
      onPress: shuffle,
      disabled: isEmpty,
    },
  ];
  const showMore = () =>
    showOptions({
      title,
      options: playActions.map(({ key, icon, label }) => ({
        icon,
        label,
        value: key,
        selected: false,
      })),
      onSelect: (value) => (value === "play" ? playAll() : shuffle()),
      deferApplyUntilDismissed: true,
    });

  const actions: TVLibraryToolbarAction[] = [
    ...(canQueue && isPlaylist ? playActions : []),
    {
      key: "sort",
      icon: "sort",
      label: t("library.sort"),
      onPress: () => showTVSheet("sort"),
    },
    {
      key: "filters",
      icon: "filters",
      label:
        activeFilters.length > 0
          ? t("library.filters.title_count", { count: activeFilters.length })
          : t("library.filters.title"),
      onPress: () => showTVSheet("filters"),
    },
    ...(canJumpToLetter
      ? [
          {
            key: "letters",
            label: t("library.letters"),
            onPress: () => showTVSheet("letters"),
          },
        ]
      : []),
    ...(showUpcoming
      ? [
          {
            key: "upcoming",
            icon: "calendar" as const,
            label: t("upcoming.title"),
            onPress: openUpcoming,
          },
        ]
      : []),
    ...(canQueue && !isPlaylist && !isEmpty
      ? [
          {
            key: "more",
            icon: "more" as const,
            label: t("adafin.detail.more_action"),
            onPress: showMore,
          },
        ]
      : []),
  ];

  return (
    <TVPage onEndReached={loadMore}>
      <TVLibraryToolbar
        title={title}
        tabs={
          hasTabs
            ? // Chosen on a press, not on focus: walking the row does not reload the grid.
              tabs.map((tab) => ({
                key: tab,
                label: t(LIBRARY_TAB_LABEL_KEYS[tab]),
                look: tab === activeTab ? "chosen" : "bare",
                onPress: () => onSelectTab(tab),
              }))
            : undefined
        }
        actions={actions}
        actionsHidden={!hasFilterBar}
        summary={activeFilters
          .map((group) => `${group.label}: ${group.summary}`)
          .join("  ·  ")}
      />

      {isLoading ? null : items.length === 0 ? (
        <TVPageNote title={t("library.no_results")} />
      ) : (
        <TVGrid columns={columns} style={isJumpLanding && styles.landing}>
          {items.map((item, index) =>
            item.Type === "Playlist" ? (
              <TVPlaylistCard
                key={item.Id}
                item={item}
                width={width}
                onPress={open}
                onLongPress={showItemActions}
                refSetter={index === 0 ? setFirstCard : undefined}
              />
            ) : (
              <TVPosterCard
                key={item.Id}
                item={item}
                width={width}
                onPress={open}
                onLongPress={showItemActions}
                refSetter={index === 0 ? setFirstCard : undefined}
              />
            ),
          )}
        </TVGrid>
      )}

      {isFetching ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : null}
    </TVPage>
  );
};

const styles = StyleSheet.create({
  playlist: { gap: scaleSize(12) },
  landing: { opacity: OUTGOING_LIST_OPACITY },
});
