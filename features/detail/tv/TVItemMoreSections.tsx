import type {
  BaseItemDto,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useTranslation } from "react-i18next";
import type { ViewInstance } from "react-native";
import { View } from "react-native";
import { Text } from "@/components/common/Text";
import { TVSimilarItems } from "@/components/TVSimilarItems";
import {
  TVCastCrewText,
  TVCastSection,
  TVCollectionsSection,
  TVSeriesNavigation,
  TVTechnicalDetails,
} from "@/components/tv";
import type { useTVCast } from "@/components/tv/useTVCast";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { TVEpisodeList } from "@/features/detail/TVEpisodeList";
import { scaleSize } from "@/utils/scaleSize";
import type { useTVItemNavigation } from "./useTVItemNavigation";

interface TVItemMoreSectionsProps {
  item: BaseItemDto;
  seasonEpisodes: BaseItemDto[];
  seriesImageUrl: string | null | undefined;
  seasonImageUrl: string | null | undefined;
  cast: ReturnType<typeof useTVCast>;
  collections: BaseItemDto[];
  mediaStreams: MediaStream[] | null | undefined;
  isOffline: boolean;
  horizontalPadding: number;
  navigation: ReturnType<typeof useTVItemNavigation>;
  showItemActions: (item: BaseItemDto) => void;
  setFirstEpisodeRef: (ref: ViewInstance | null) => void;
  setFirstActorCardRef: (ref: ViewInstance | null) => void;
}

/** Below the header: season episodes, series, cast, collections, credits, details, similar items. */
export function TVItemMoreSections({
  item,
  seasonEpisodes,
  seriesImageUrl,
  seasonImageUrl,
  cast,
  collections,
  mediaStreams,
  isOffline,
  horizontalPadding,
  navigation,
  showItemActions,
  setFirstEpisodeRef,
  setFirstActorCardRef,
}: TVItemMoreSectionsProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();
  const { cards: fullCast, castInText } = cast;

  return (
    <View style={{ marginTop: scaleSize(40) }}>
      {item.Type === "Episode" && seasonEpisodes.length > 1 && (
        <View style={{ marginBottom: scaleSize(40) }}>
          <Text
            style={{
              fontSize: typography.heading,
              fontWeight: "600",
              color: "#FFFFFF",
              marginBottom: scaleSize(24),
            }}
          >
            {t("item_card.more_from_this_season")}
          </Text>

          <TVEpisodeList
            episodes={seasonEpisodes}
            currentEpisodeId={item.Id}
            onEpisodePress={navigation.handleEpisodePress}
            onEpisodeLongPress={showItemActions}
            firstEpisodeRefSetter={setFirstEpisodeRef}
            horizontalPadding={horizontalPadding}
          />
        </View>
      )}

      {/* Episode only */}
      <TVSeriesNavigation
        item={item}
        seriesImageUrl={seriesImageUrl}
        seasonImageUrl={seasonImageUrl}
        onSeriesPress={navigation.handleSeriesPress}
        onSeasonPress={navigation.handleSeasonPress}
      />

      {fullCast.length > 0 && (
        <TVCastSection
          cast={fullCast}
          onActorPress={navigation.handleActorPress}
          firstActorRefSetter={setFirstActorCardRef}
          horizontalPadding={horizontalPadding}
        />
      )}

      {/* Collections (Jellyfin 12 and newer). Gated here as well as in the
          query: a disabled query still hands back what it cached online. */}
      {!isOffline && (
        <TVCollectionsSection
          collections={collections}
          onCollectionPress={navigation.handleCollectionPress}
          horizontalPadding={horizontalPadding}
        />
      )}

      {/* Credits lines: directors, writers, etc. */}
      <TVCastCrewText
        people={item.People}
        onPersonPress={isOffline ? undefined : navigation.handleActorPress}
        showCast={castInText}
      />

      {mediaStreams && mediaStreams.length > 0 && (
        <TVTechnicalDetails mediaStreams={mediaStreams} />
      )}

      {/* Last, as on the phone. Only a movie or a series has any, and the
          row draws nothing otherwise. */}
      {!isOffline && (
        <TVSimilarItems item={item} horizontalPadding={horizontalPadding} />
      )}
    </View>
  );
}
