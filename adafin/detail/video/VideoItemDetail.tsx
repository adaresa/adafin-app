import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout } from "@/adafin/design/space";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { ItemCollections } from "@/components/ItemCollections";
import type { SelectedOptions } from "@/components/ItemContent";
import { ItemTechnicalDetails } from "@/components/ItemTechnicalDetails";
import { ItemCredits } from "@/components/item/ItemCredits";
import { ItemPeopleSections } from "@/components/item/ItemPeopleSections";
import { useMediaOptionGroups } from "@/components/MediaSourceButton";
import { usePlayButtonPress } from "@/components/PlayButton";
import { Ratings } from "@/components/Ratings";
import { SimilarItems } from "@/components/SimilarItems";
import { SeasonEpisodesCarousel } from "@/components/series/SeasonEpisodesCarousel";
import { SyncPlayButton } from "@/components/syncplay/SyncPlayButton";
import { SyncPlayQueueButton } from "@/components/syncplay/SyncPlayQueueButton";
import useRouter from "@/hooks/useAppRouter";
import { useFavorite } from "@/hooks/useFavorite";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { apiAtom } from "@/utils/atoms/api";
import { isPlayableItem } from "@/utils/jellyfin/media/isPlayableItem";
import { type DetailAction, DetailActions } from "../DetailActions";
import { DetailHero } from "../DetailHero";
import { DetailOverview } from "../DetailOverview";
import { DetailPrimary } from "../DetailPrimary";
import { UnitsHeader } from "../UnitsHeader";
import { useDetailHeader } from "../useDetailHeader";
import { heroImages } from "./images";
import { playText, videoEyebrow, videoMeta } from "./presentation";
import { usePlayOptions } from "./usePlayOptions";
import { useVideoMore } from "./useVideoMore";
import { VideoDownloadControl } from "./VideoDownload";

// Cast is off on TV, and TV never draws this page.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

interface Props {
  item: BaseItemDto;
  /** The item again with its media sources, loaded behind it. */
  itemWithSources?: BaseItemDto | null;
}

/**
 * A film's or an episode's page on the detail template (design brief §4.4;
 * a film has no units, its technical details stand in). Everything upstream's
 * `ItemContent` offered is here: Play (resume, downloaded-copy and Chromecast
 * questions), SyncPlay, the download sheet, watched, favourite, the media
 * options (quality, version, audio, subtitles) in More with the trailer,
 * watchlists and play on another device, then the season's other episodes,
 * technical details, credits, cast, collections and similar titles.
 */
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
  const { width: windowWidth } = useWindowDimensions();
  const isOffline = useOfflineMode();
  const { isFavorite, toggleFavorite } = useFavorite(item);
  // Until the chosen version's own state is in, the toggle would mark the
  // primary version instead (upstream's rule).
  const playedItem = versionItem ?? item;
  const markPlayed = useMarkAsPlayed([playedItem]);
  const play = usePlayButtonPress(playItem ?? item, selectedOptions);

  const playbackGroups = useMediaOptionGroups({
    item: itemWithSources,
    selectedOptions,
    setSelectedOptions,
  });
  const more = useVideoMore({
    item,
    playbackGroups: isOffline || !itemWithSources ? undefined : playbackGroups,
  });

  const headerRight = useCallback(
    () => (
      <HeaderButtonGroup>
        {Chromecast ? <Chromecast.Chromecast /> : null}
        {/* A group plays from the server: a download has nothing to start
            one with. */}
        {item.Type !== "Program" && !isOffline ? (
          <SyncPlayButton items={[item]} title={item.Name} />
        ) : null}
      </HeaderButtonGroup>
    ),
    [item, isOffline],
  );
  useDetailHeader(headerRight);

  const isEpisode = item.Type === "Episode";
  const images = heroImages(api, item, false, windowWidth);
  const playable = isPlayableItem(item);
  const primary = playText(t, playItem ?? item);
  const played = Boolean(playedItem.UserData?.Played);

  const actions: DetailAction[] = [];
  if (itemWithSources && item.Type !== "Program") {
    actions.push({
      key: "download",
      label: t("adafin.detail.download"),
      control: <VideoDownloadControl item={itemWithSources} />,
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
        accessibilityLabel: isFavorite
          ? t("adafin.detail.unfavorite_hint")
          : t("adafin.detail.favorite_hint"),
        onPress: toggleFavorite,
      },
    );
  }
  if (more.action.onPress) actions.push(more.action);

  const source = selectedOptions.mediaSource;
  const showDetails =
    !isOffline && (source?.MediaStreams?.length ?? 0) > 0 && source;

  return (
    <View style={styles.page}>
      <ScrollView
        contentInsetAdjustmentBehavior='never'
        contentContainerStyle={{
          paddingBottom: insets.bottom + 100,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <DetailHero
          backdrop={images.backdrop}
          poster={images.poster}
          kind={isEpisode ? "show" : "movie"}
          eyebrow={videoEyebrow(t, item)}
          title={item.Name ?? ""}
          meta={videoMeta(t, item)}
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
        <DetailPrimary
          label={playable ? primary.label : undefined}
          icon='play'
          onPress={play}
          // The resume point shown is still the primary version's.
          disabled={pending}
          accessibilityHint={t("accessibility.play_hint")}
          accessory={<SyncPlayQueueButton items={[item]} />}
          progressLine={playable ? primary.side : undefined}
          fraction={playable ? primary.fraction : undefined}
          notice={playable ? undefined : t("player.unsupported_item_type")}
        />
        <DetailActions actions={actions} />
        <DetailOverview text={item.Overview} />
        <View style={styles.ratings}>
          <Ratings item={item} />
        </View>

        {isEpisode ? (
          <>
            <UnitsHeader title={t("item_card.more_from_this_season")} />
            <SeasonEpisodesCarousel item={item} />
          </>
        ) : null}

        {showDetails ? (
          <View style={styles.block}>
            <ItemTechnicalDetails source={showDetails} />
          </View>
        ) : null}

        <View style={styles.credits}>
          <ItemCredits people={item.People} />
        </View>

        {item.Type !== "Program" ? (
          <View>
            <ItemPeopleSections item={item} />
            {!isOffline ? <ItemCollections itemId={item.Id} /> : null}
            {!isOffline ? <SimilarItems item={item} /> : null}
          </View>
        ) : null}
      </ScrollView>
      {more.overlays}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  ratings: { paddingHorizontal: layout.screenMargin, paddingTop: 4 },
  block: { paddingTop: layout.sectionGapAbove - 8 },
  credits: { paddingHorizontal: layout.screenMargin, paddingVertical: 16 },
});
