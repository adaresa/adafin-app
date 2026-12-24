import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ItemCollections } from "@/components/ItemCollections";
import type { SelectedOptions } from "@/components/ItemContent";
import { useMediaOptionGroups } from "@/components/MediaSourceButton";
import { usePlayButtonPress } from "@/components/PlayButton";
import { Ratings } from "@/components/Ratings";
import { SimilarItems } from "@/components/SimilarItems";
import { layout } from "@/design/space";
import { ItemCredits } from "@/features/detail/ItemCredits";
import { ItemPeopleSections } from "@/features/detail/ItemPeopleSections";
import { SeasonEpisodesCarousel } from "@/features/detail/SeasonEpisodesCarousel";
import { usePlaysOn } from "@/features/remote/usePlaysOn";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import { SyncPlayQueueButton } from "@/features/syncplay/SyncPlayQueueButton";
import useRouter from "@/hooks/useAppRouter";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useFavorite } from "@/hooks/useFavorite";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { apiAtom } from "@/utils/atoms/api";
import {
  hasNoSource,
  isPlayableItem,
  unplayableReasonKey,
} from "@/utils/jellyfin/media/isPlayableItem";
import { type DetailAction, DetailActions } from "../DetailActions";
import { DetailHero } from "../DetailHero";
import { DetailOverview } from "../DetailOverview";
import { DetailPage } from "../DetailPage";
import { DetailPrimary } from "../DetailPrimary";
import { DetailTop } from "../DetailTop";
import { UnitsHeader } from "../UnitsHeader";
import { useDetailRefresh } from "../useDetailRefresh";
import { qualityLabels } from "./fileDetails";
import { heroImages } from "./images";
import { playText, videoEyebrow, videoMeta } from "./presentation";
import { usePlayOptions } from "./usePlayOptions";
import { useVideoHeaderActions } from "./useVideoHeaderActions";
import { useVideoMore } from "./useVideoMore";
import { VideoDownloadControl } from "./VideoDownload";

interface Props {
  item: BaseItemDto;
  /** The item again with its media sources, loaded behind it. */
  itemWithSources?: BaseItemDto | null;
}

/** A film's or an episode's page; a film has no units. */
export function VideoItemDetail({ item, itemWithSources }: Props) {
  const options = usePlayOptions(item, itemWithSources);
  if (!options.selectedOptions) return null;
  return (
    <VideoItemBody
      item={item}
      itemWithSources={itemWithSources}
      {...options}
      selectedOptions={options.selectedOptions}
    />
  );
}

function VideoItemBody({
  item,
  itemWithSources,
  selectedOptions,
  setSelectedOptions,
  playItem,
  versionItem,
  pending,
}: Props &
  Omit<ReturnType<typeof usePlayOptions>, "selectedOptions"> & {
    selectedOptions: SelectedOptions;
  }) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const { width: windowWidth } = useWindowDimensions();
  const isOffline = useOfflineMode();
  const { isFavorite, toggleFavorite } = useFavorite(item);
  // Until the chosen version's own state is in, the toggle would mark the
  // primary version instead.
  const playedItem = versionItem ?? item;
  const markPlayed = useMarkAsPlayed([playedItem]);
  const playsOn = usePlaysOn();
  const play = usePlayButtonPress(playItem ?? item, selectedOptions);

  const playbackGroups = useMediaOptionGroups({
    item: itemWithSources,
    selectedOptions,
    setSelectedOptions,
  });
  const groupItems = useMemo(() => [item], [item]);
  const more = useVideoMore({
    item,
    playbackGroups: isOffline || !itemWithSources ? undefined : playbackGroups,
    source: selectedOptions.mediaSource,
    groupItems,
  });

  const { onScroll, onTitleLayout } = useVideoHeaderActions({
    items: groupItems,
    title: item.Name,
    cast: true,
    // A group plays from the server: a download has nothing to start one with.
    syncPlay: item.Type !== "Program" && !isOffline,
  });

  const isEpisode = item.Type === "Episode";
  const refreshControl = useDetailRefresh(
    [
      ["item", item.Id],
      // The season's episodes below.
      ...(isEpisode && item.SeasonId ? [["episodes", item.SeasonId]] : []),
    ],
    isOffline,
  );
  const images = heroImages(api, item, false, windowWidth);
  const playable = isPlayableItem(item);
  const { availabilityLabel } = useEpisodeAirLabels();
  const primary = playText(t, playItem ?? item);
  const played = Boolean(playedItem.UserData?.Played);

  const actions: DetailAction[] = [];
  if (itemWithSources && item.Type !== "Program" && !hasNoSource(item)) {
    actions.push({
      key: "download",
      label: t("adafin.detail.download"),
      control: (cell) => (
        <VideoDownloadControl item={itemWithSources} cell={cell} />
      ),
    });
  }
  if (item.Type !== "Program") {
    actions.push(
      {
        key: "watched",
        label: t("adafin.media.watched"),
        icon: played ? "watchedFilled" : "watched",
        active: played,
        accessibilityLabel: played
          ? t("item_card.mark_unplayed")
          : t("item_card.mark_played"),
        onPress: pending ? undefined : () => void markPlayed(!played),
      },
      {
        key: "favorite",
        label: t("adafin.detail.favorite"),
        icon: isFavorite ? "favoriteFilled" : "favorite",
        active: isFavorite,
        // Marking watched plays its own; a favourite has none.
        haptic: "toggle",
        accessibilityLabel: isFavorite
          ? t("adafin.detail.unfavorite_hint")
          : t("adafin.detail.favorite_hint"),
        onPress: toggleFavorite,
      },
    );
  }
  if (more.action.onPress) actions.push(more.action);

  return (
    <DetailPage>
      <ScrollView
        contentInsetAdjustmentBehavior='never'
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={refreshControl}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 100 + miniBars,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <DetailTop
          hero={
            <DetailHero
              backdrop={images.backdrop}
              poster={images.poster}
              kind={isEpisode ? "show" : "movie"}
              eyebrow={videoEyebrow(t, item)}
              title={item.Name ?? ""}
              onTitleLayout={onTitleLayout}
              meta={[
                ...videoMeta(t, item),
                ...qualityLabels(t, selectedOptions.mediaSource),
              ]}
              onPosterPress={
                isEpisode && item.SeriesId
                  ? () =>
                      router.push({
                        pathname: "/series/[id]",
                        params: { id: item.SeriesId! },
                      })
                  : undefined
              }
              posterAccessibilityLabel={
                item.SeriesName
                  ? t("adafin.detail.open_series", { series: item.SeriesName })
                  : undefined
              }
            />
          }
          primary={
            <DetailPrimary
              label={playable ? primary.label : undefined}
              icon='play'
              onPress={play}
              // The resume point shown is still the primary version's.
              disabled={pending}
              accessibilityHint={t("accessibility.play_hint")}
              accessory={<SyncPlayQueueButton items={[item]} />}
              playsOn={playsOn}
              progressLine={playable ? primary.side : undefined}
              fraction={playable ? primary.fraction : undefined}
              notice={
                playable
                  ? undefined
                  : (availabilityLabel(item) ?? t(unplayableReasonKey(item)))
              }
            />
          }
          actions={<DetailActions actions={actions} />}
          overview={<DetailOverview text={item.Overview} />}
          ratings={
            // An episode's meta line names its show instead of the age rating.
            <Ratings item={item} hideOfficialRating={!isEpisode} />
          }
        />

        {isEpisode && item.SeasonId ? (
          <>
            <UnitsHeader title={t("item_card.more_from_this_season")} />
            <SeasonEpisodesCarousel item={item} />
          </>
        ) : null}

        <View style={styles.credits}>
          <ItemCredits people={item.People} />
        </View>

        {item.Type !== "Program" ? (
          <View>
            <ItemPeopleSections item={item} />
            {!isOffline ? <ItemCollections itemId={item.Id} /> : null}
            {!isOffline ? <SimilarItems item={item} className='mt-4' /> : null}
          </View>
        ) : null}
      </ScrollView>
      {more.overlays}
    </DetailPage>
  );
}

const styles = StyleSheet.create({
  credits: { paddingHorizontal: layout.screenMargin, paddingVertical: 16 },
});
