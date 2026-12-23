import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import { TVMediaCard } from "@/components/tv/TVMediaCard";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { aspect } from "@/design/space";
import {
  TV_EPISODE_GAP,
  TV_EPISODE_WIDTH,
  TVEpisodeCard,
} from "@/features/detail/tv/TVEpisodeCard";
import { TVEpisodesSkeleton } from "@/features/detail/tv/TVEpisodeRow";
import { formatSeerrDate, seerrLocaleTag } from "@/features/seerr/dates";
import {
  type SeasonRow,
  seasonRows,
  unrequestedSeasons,
} from "@/features/seerr/seasons";
import type { SeasonWithEpisodes, TvDetails } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPublicSettings } from "@/features/seerr/useSeerrPublicSettings";
import type { CardModel } from "@/utils/media/cardModel";
import { scaleSize } from "@/utils/scaleSize";
import { seasonRequestState, TVRequestStatus } from "./TVRequestStatus";

type Episode = NonNullable<SeasonWithEpisodes["episodes"]>[number];

const nothing = () => {};

/** A show's seasons as Seerr has them: where each stands, asking for one, and its episodes. */
export function TVSeerrSeasons({
  details,
  offersRequest,
  onRequestSeason,
}: {
  details: TvDetails;
  offersRequest: boolean;
  onRequestSeason: (seasonNumber: number) => void;
}) {
  const { t } = useTranslation();
  const margin = useScaledTVSizes().padding.horizontal;
  const publicSettings = useSeerrPublicSettings();
  const specials = publicSettings?.enableSpecialEpisodes === true;
  const partial = publicSettings?.partialRequestsEnabled !== false;

  const rows = useMemo(
    () =>
      seasonRows(details, { specials }).sort(
        (a, b) => a.seasonNumber - b.seasonNumber,
      ),
    [details, specials],
  );
  const unrequested = useMemo(
    () => unrequestedSeasons(details, { specials }),
    [details, specials],
  );
  const [chosen, setChosen] = useState<number>();
  const [chosenPill, setChosenPill] = useState<ViewInstance | null>(null);
  const current =
    rows.find((row) => row.seasonNumber === chosen) ??
    rows.find((row) => row.seasonNumber > 0) ??
    rows[0];
  if (!current) return null;

  const requestable =
    offersRequest && partial && unrequested.includes(current.seasonNumber);
  const name = ({ seasonNumber }: SeasonRow) =>
    seasonNumber === 0
      ? t("seerr.specials")
      : t("seerr.season_number", { season_number: seasonNumber });
  const status = seasonRequestState(current);

  return (
    <View {...TV_SNAP_ROW}>
      <TVFocusGuideView
        autoFocus
        destinations={chosenPill ? [chosenPill] : undefined}
        style={{ marginHorizontal: -margin }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.list}
          contentContainerStyle={[styles.pills, { paddingHorizontal: margin }]}
        >
          {rows.map((row) => {
            const isCurrent = row === current;
            return (
              <TVPill
                key={row.seasonNumber}
                label={name(row)}
                look={isCurrent ? "chosen" : "bare"}
                onPress={() => setChosen(row.seasonNumber)}
                refSetter={isCurrent ? setChosenPill : undefined}
              />
            );
          })}
        </ScrollView>
      </TVFocusGuideView>
      <TVFocusGuideView autoFocus style={styles.about}>
        <TVText color='text2' tabular>
          {t("adafin.detail.episodes_count", { count: current.episodeCount })}
        </TVText>
        {status ? <TVRequestStatus state={status} /> : null}
        {requestable ? (
          <TVPill
            icon='add'
            label={t("adafin.search.request_title", {
              title: name(current),
            })}
            onPress={() => onRequestSeason(current.seasonNumber)}
          />
        ) : null}
      </TVFocusGuideView>
      <Episodes
        key={current.seasonNumber}
        showId={details.id}
        seasonNumber={current.seasonNumber}
      />
    </View>
  );
}

function Episodes({
  showId,
  seasonNumber,
}: {
  showId: number;
  seasonNumber: number;
}) {
  const { t } = useTranslation();
  const margin = useScaledTVSizes().padding.horizontal;
  const { seerrApi, seerrLocale, seerrRegion } = useSeerr();
  const dateTag = seerrLocaleTag(seerrLocale, seerrRegion);
  const { data, isLoading } = useQuery({
    queryKey: ["seerr", showId, "season", seasonNumber],
    queryFn: async () => seerrApi?.tvSeason(showId, seasonNumber),
    enabled: !!seerrApi,
  });
  if (isLoading) return <TVEpisodesSkeleton />;

  const cardOf = (episode: Episode): CardModel => {
    const image = {
      uri: seerrApi?.episodeStill(episode.stillPath),
      aspect: aspect.landscape,
      fit: "fill" as const,
    };
    const title = `${episode.episodeNumber}. ${episode.name}`;
    return {
      id: String(episode.id),
      kind: "episode",
      mediaKind: "show",
      mediaLabel: t("adafin.media.kind_show"),
      title,
      subtitle: formatSeerrDate(episode.airDate, dateTag) ?? " ",
      poster: image,
      wide: image,
      badges: { newCount: 0, downloaded: false, finished: false },
      accessibilityLabel: title,
    };
  };

  return (
    <FlatList
      horizontal
      data={data?.episodes ?? []}
      keyExtractor={(episode) => String(episode.id)}
      showsHorizontalScrollIndicator={false}
      style={[styles.list, { marginHorizontal: -margin }]}
      contentContainerStyle={[styles.cards, { paddingHorizontal: margin }]}
      removeClippedSubviews={false}
      renderItem={({ item }) => (
        <TVEpisodeCard overview={item.overview}>
          {/* Nothing to open, as on the phone: there to be read along. */}
          <TVMediaCard
            card={cardOf(item)}
            shape='wide'
            width={TV_EPISODE_WIDTH}
            onPress={nothing}
          />
        </TVEpisodeCard>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { overflow: "visible" },
  pills: { gap: scaleSize(12), paddingVertical: scaleSize(8) },
  cards: { gap: TV_EPISODE_GAP, paddingVertical: scaleSize(14) },
  about: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(20),
    // As tall with the button as without it: the episodes stay where they are.
    minHeight: scaleSize(88),
  },
});
