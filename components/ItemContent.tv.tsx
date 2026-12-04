import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import React, { useState } from "react";
import {
  ScrollView,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TVBackdrop, TVProgressBar } from "@/components/tv";
import { useTVCast } from "@/components/tv/useTVCast";
import { TV_DETAIL_HEADER_MIN_HEIGHT_RATIO } from "@/constants/TVDetailLayout";
import { TVItemActionRow } from "@/features/detail/tv/TVItemActionRow";
import { TVItemMoreSections } from "@/features/detail/tv/TVItemMoreSections";
import { TVItemPoster } from "@/features/detail/tv/TVItemPoster";
import { TVItemSummary } from "@/features/detail/tv/TVItemSummary";
import { TVPlaybackOptionsRow } from "@/features/detail/tv/TVPlaybackOptionsRow";
import { useTVItemImages } from "@/features/detail/tv/useTVItemImages";
import { useTVItemNavigation } from "@/features/detail/tv/useTVItemNavigation";
import { useTVItemPlay } from "@/features/detail/tv/useTVItemPlay";
import { useTVItemSelection } from "@/features/detail/tv/useTVItemSelection";
import { useTVSeasonEpisodes } from "@/features/detail/tv/useTVSeasonEpisodes";
import { useTVTrackOptions } from "@/features/detail/tv/useTVTrackOptions";
import { useImageColorsReturn } from "@/hooks/useImageColorsReturn";
import { useItemCollections } from "@/hooks/useItemCollections";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useTVThemeMusic } from "@/hooks/useTVThemeMusic";
import { useDownload } from "@/providers/DownloadProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useSettings } from "@/utils/atoms/settings";
import { isPlayableItem } from "@/utils/jellyfin/media/isPlayableItem";
import { scaleSize } from "@/utils/scaleSize";
import { runtimeTicksToMinutes } from "@/utils/time";

// One array for "no collections", so the memoized section is not handed a new
// one on every render.
const EMPTY_COLLECTIONS: BaseItemDto[] = [];

interface ItemContentTVProps {
  item?: BaseItemDto | null;
  itemWithSources?: BaseItemDto | null;
  isLoading?: boolean;
}

export type { SelectedOptions } from "@/components/ItemContent";

// Export as both ItemContentTV (for direct requires) and ItemContent (for platform-resolved imports)
export const ItemContentTV: React.FC<ItemContentTVProps> = React.memo(
  ({ item, itemWithSources }) => {
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const isOffline = useOfflineMode();
    const { enabled: inSyncPlayGroup } = useSyncPlay();
    const { getDownloadedItemById } = useDownload();
    // A download pins the tracks it was pulled with, and only the record knows
    // them: resolving against the server media source hands back an index for a
    // stream the local file may not contain.
    const downloadedTracks =
      isOffline && item?.Id
        ? getDownloadedItemById(item.Id)?.userData
        : undefined;
    const { settings } = useSettings();
    const insets = useSafeAreaInsets();
    const { showItemActions } = useTVItemActionModal();

    useImageColorsReturn({ item });

    // Auto-play theme music (handles fade in/out and cleanup)
    useTVThemeMusic(item?.Id);

    const [_firstEpisodeRef, setFirstEpisodeRef] =
      useState<ViewInstance | null>(null);

    const seasonEpisodes = useTVSeasonEpisodes(item);

    // A downloaded item has no server to ask, and a Program is not a library
    // item.
    const { data: collections = EMPTY_COLLECTIONS } = useItemCollections(
      item?.Id,
      !isOffline && item?.Type !== "Program",
    );

    const {
      selectedOptions,
      setSelectedOptions,
      versionItem,
      isVersionPending,
      userData,
      runTimeTicks,
    } = useTVItemSelection({
      item,
      itemWithSources,
      settings,
      downloadedTracks,
    });

    const handlePlay = useTVItemPlay({
      item,
      selectedOptions,
      isOffline,
      isVersionPending,
      userData,
      settings,
    });

    const [_firstActorCardRef, setFirstActorCardRef] =
      useState<ViewInstance | null>(null);

    const tracks = useTVTrackOptions({
      item,
      itemWithSources,
      settings,
      selectedOptions,
      setSelectedOptions,
    });

    const year = item?.ProductionYear;
    const duration = runTimeTicks ? runtimeTicksToMinutes(runTimeTicks) : null;
    const hasProgress = (userData?.PlaybackPositionTicks ?? 0) > 0;
    const remainingTime = hasProgress
      ? runtimeTicksToMinutes(
          (runTimeTicks || 0) - (userData?.PlaybackPositionTicks || 0),
        )
      : null;

    // The cast cards, and whether the text line names the cast instead.
    const cast = useTVCast(item);

    const images = useTVItemImages(item, settings, windowWidth);
    const navigation = useTVItemNavigation(item);

    if (!item || !selectedOptions) return null;

    const playable = isPlayableItem(item);
    const horizontalPadding = insets.left + scaleSize(80);

    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000000",
        }}
      >
        <TVBackdrop item={item} />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: insets.top + scaleSize(140),
            paddingBottom: insets.bottom + scaleSize(60),
            paddingHorizontal: insets.left + scaleSize(80),
          }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              flexDirection: "row",
              minHeight: windowHeight * TV_DETAIL_HEADER_MIN_HEIGHT_RATIO,
            }}
          >
            <View style={{ flex: 1, justifyContent: "center" }}>
              <TVItemSummary
                item={item}
                logoUrl={images.logoUrl}
                year={year}
                duration={duration}
                playable={playable}
                windowWidth={windowWidth}
              />

              <TVItemActionRow
                item={item}
                playable={playable}
                onPlay={handlePlay}
                hasProgress={hasProgress}
                remainingTime={remainingTime}
                inSyncPlayGroup={inSyncPlayGroup}
                isOffline={isOffline}
                versionItem={versionItem}
                isVersionPending={isVersionPending}
              />

              {playable && (
                <TVPlaybackOptionsRow
                  item={item}
                  selectedOptions={selectedOptions}
                  tracks={tracks}
                />
              )}

              {hasProgress && !!runTimeTicks && (
                <TVProgressBar
                  progress={
                    (userData?.PlaybackPositionTicks || 0) / runTimeTicks
                  }
                  fillColor='#FFFFFF'
                />
              )}
            </View>

            <TVItemPoster
              item={item}
              episodeImageUrl={images.episodeImageUrl}
              width={images.detailImageWidth}
              height={images.detailImageHeight}
            />
          </View>

          <TVItemMoreSections
            item={item}
            seasonEpisodes={seasonEpisodes}
            seriesImageUrl={images.seriesImageUrl}
            seasonImageUrl={images.seasonImageUrl}
            cast={cast}
            collections={collections}
            mediaStreams={selectedOptions.mediaSource?.MediaStreams}
            isOffline={isOffline}
            horizontalPadding={horizontalPadding}
            navigation={navigation}
            showItemActions={showItemActions}
            setFirstEpisodeRef={setFirstEpisodeRef}
            setFirstActorCardRef={setFirstActorCardRef}
          />
        </ScrollView>
      </View>
    );
  },
);

// Alias for the explicit require() in ItemContent.tsx / items/page.tsx —
// Metro does NOT auto-resolve .tv.tsx suffixes in this project.
export const ItemContent = ItemContentTV;
