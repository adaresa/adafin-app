import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { ratingLabels } from "@/features/detail/tv/ratingLabels";
import { TVDetailPage } from "@/features/detail/tv/TVDetailPage";
import { TVDetailSections } from "@/features/detail/tv/TVDetailSections";
import { TVEpisodeRow } from "@/features/detail/tv/TVEpisodeRow";
import { TVFavoritePill } from "@/features/detail/tv/TVFavoritePill";
import { tvDetailImages } from "@/features/detail/tv/tvDetailImages";
import {
  useTVDetailMore,
  useTVTrackPanel,
} from "@/features/detail/tv/useTVDetailMenus";
import { useTVEpisodeMenu } from "@/features/detail/tv/useTVEpisodeMenu";
import { useTVItemPlay } from "@/features/detail/tv/useTVItemPlay";
import { useTVItemSelection } from "@/features/detail/tv/useTVItemSelection";
import { useTVPlayEpisode } from "@/features/detail/tv/useTVPlayEpisode";
import { useTVSeasonEpisodes } from "@/features/detail/tv/useTVSeasonEpisodes";
import { useTVTrackOptions } from "@/features/detail/tv/useTVTrackOptions";
import { qualityLabels } from "@/features/detail/video/fileDetails";
import {
  playText,
  videoEyebrow,
  videoMeta,
} from "@/features/detail/video/presentation";
import useRouter from "@/hooks/useAppRouter";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useTVThemeMusic } from "@/hooks/useTVThemeMusic";
import { useDownload } from "@/providers/DownloadProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { apiAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import {
  isPlayableItem,
  unplayableReasonKey,
} from "@/utils/jellyfin/media/isPlayableItem";

export type { SelectedOptions } from "@/components/ItemContent";

interface ItemContentTVProps {
  item?: BaseItemDto | null;
  itemWithSources?: BaseItemDto | null;
  isLoading?: boolean;
}

/** A film, an episode or any other single title on the TV. */
export const ItemContentTV = memo(function ItemContentTV({
  item,
  itemWithSources,
}: ItemContentTVProps) {
  if (!item) return null;
  return <TVItem item={item} itemWithSources={itemWithSources} />;
});

function TVItem({
  item,
  itemWithSources,
}: {
  item: BaseItemDto;
  itemWithSources?: BaseItemDto | null;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const window = useWindowDimensions();
  const isOffline = useOfflineMode();
  const { settings } = useSettings();
  const { enabled: inSyncPlayGroup } = useSyncPlay();
  const { getDownloadedItemById } = useDownload();
  const { availabilityLabel } = useEpisodeAirLabels();
  useTVThemeMusic(item.Id);

  // A download pins its tracks and only the record knows them: server indexes may not exist locally.
  const downloadedTracks =
    isOffline && item.Id ? getDownloadedItemById(item.Id)?.userData : undefined;
  const selection = useTVItemSelection({
    item,
    itemWithSources,
    settings,
    downloadedTracks,
  });
  const { selectedOptions, versionItem, userData, runTimeTicks } = selection;
  const play = useTVItemPlay({
    item,
    selectedOptions,
    isOffline,
    isVersionPending: selection.isVersionPending,
    userData,
  });
  const tracks = useTVTrackOptions({
    item,
    itemWithSources,
    settings,
    selectedOptions,
    setSelectedOptions: selection.setSelectedOptions,
  });
  const openTracks = useTVTrackPanel({
    item,
    tracks,
  });
  const openMore = useTVDetailMore({
    item,
    playedItem: versionItem ?? item,
    groupItems: [item],
    playback: selectedOptions
      ? { tracks, selected: selectedOptions }
      : undefined,
  });

  // A Season, a Book or a folder can land here with no stream, and an episode without a file.
  const missing = availabilityLabel(item);
  const playable = !missing && isPlayableItem(item);
  // The chosen version's own resume point, against its own length.
  const shown = {
    ...item,
    UserData: userData ?? undefined,
    RunTimeTicks: runTimeTicks,
  };
  const primary = playText(t, shown);
  const started = !userData?.Played && primary.fraction !== undefined;

  return (
    <TVDetailPage
      {...tvDetailImages(api, item, window)}
      eyebrow={videoEyebrow(t, item)}
      title={item.Name ?? ""}
      meta={[
        ...videoMeta(t, shown),
        ...ratingLabels(item),
        ...qualityLabels(t, selectedOptions?.mediaSource),
      ]}
      progress={
        playable && primary.fraction !== undefined
          ? { fraction: primary.fraction, line: primary.side }
          : undefined
      }
      overview={item.Overview}
      notice={playable ? undefined : (missing ?? t(unplayableReasonKey(item)))}
      actions={
        <>
          {playable ? (
            <TVPill
              look='primary'
              // In a group this button plays for everyone in it.
              icon={inSyncPlayGroup && !isOffline ? "person" : "play"}
              label={primary.label}
              onPress={() => play()}
              hasTVPreferredFocus
            />
          ) : null}
          {playable && started ? (
            <TVPill
              icon='restart'
              label={t("item_card.play_from_start")}
              onPress={() => play({ fromStart: true })}
            />
          ) : null}
          {playable && openTracks ? (
            <TVPill
              icon='subtitles'
              label={t("player.audio_and_subtitles")}
              onPress={openTracks}
            />
          ) : null}
          {!isOffline ? (
            <TVFavoritePill item={item} hasTVPreferredFocus={!playable} />
          ) : null}
          {openMore ? (
            <TVPill
              icon='more'
              label={t("adafin.detail.more_action")}
              onPress={openMore}
            />
          ) : null}
        </>
      }
    >
      {item.Type === "Episode" ? <SeasonOf item={item} /> : null}
      <TVDetailSections item={item} />
    </TVDetailPage>
  );
}

/** The rest of an episode's season, open at the episode after it. */
function SeasonOf({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation();
  const router = useRouter();
  const episodes = useTVSeasonEpisodes(item);
  const play = useTVPlayEpisode();
  const open = useCallback(
    (episode: BaseItemDto) =>
      router.replace({
        pathname: "/items/page",
        params: { id: episode.Id ?? "" },
      }),
    [router],
  );
  const press = useCallback(
    (episode: BaseItemDto) =>
      episode.LocationType === "Virtual" ? open(episode) : play(episode),
    [open, play],
  );
  const openMenu = useTVEpisodeMenu({ onOpen: open });
  if (episodes.length < 2) return null;
  const at = episodes.findIndex(({ Id }) => Id === item.Id);
  return (
    <View {...TV_SNAP_ROW}>
      <TVSectionTitle>{t("item_card.more_from_this_season")}</TVSectionTitle>
      <TVEpisodeRow
        episodes={episodes}
        startId={(episodes[at + 1] ?? item).Id}
        emptyText=''
        onPress={press}
        onLongPress={openMenu}
      />
    </View>
  );
}

// For the explicit require() in ItemContent.tsx and items/page.tsx: Metro doesn't resolve .tv.tsx here.
export const ItemContent = ItemContentTV;
