import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { InfiniteScrollingCollectionList } from "@/components/home/InfiniteScrollingCollectionList";
import { StreamystatsPromotedWatchlists } from "@/components/home/StreamystatsPromotedWatchlists";
import { StreamystatsRecommendations } from "@/components/home/StreamystatsRecommendations";
import { UPCOMING_HOME_PAGE_SIZE } from "@/constants/Upcoming";
import { fetchUpcomingEpisodes } from "@/hooks/useUpcomingEpisodes";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { fetchCustomHomeSection } from "@/utils/customHomeSection";

const CUSTOM_PAGE_SIZE = 10;

/**
 * Upstream's optional Home rows, kept below ours in their own look until a
 * later milestone redraws them: the companion plugin's custom sections, the
 * Upcoming row, and Streamystats' rows. Each is off unless the user or the
 * server's plugin turned it on, so a stock Adafin Home ends with Recently
 * added. They load after Home's own rows (`enabled`).
 */
export function HomeExtras({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id ?? undefined;
  const { settings } = useSettings();
  if (!api || !userId) return null;

  const custom = settings.home?.sections ?? [];
  const streamystats =
    settings.streamyStatsMovieRecommendations ||
    settings.streamyStatsSeriesRecommendations ||
    settings.streamyStatsPromotedWatchlists;
  if (!custom.length && !settings.showUpcomingOnHome && !streamystats) {
    return null;
  }

  return (
    <View style={styles.extras}>
      {settings.showUpcomingOnHome ? (
        <InfiniteScrollingCollectionList
          title={t("upcoming.title")}
          queryKey={["home", "upcoming", userId]}
          queryFn={({ pageParam = 0 }) =>
            fetchUpcomingEpisodes(api, {
              userId,
              startIndex: pageParam,
              limit: UPCOMING_HOME_PAGE_SIZE,
            })
          }
          orientation='horizontal'
          pageSize={UPCOMING_HOME_PAGE_SIZE}
          hideIfEmpty
          enabled={enabled}
          showParentTitle
        />
      ) : null}
      {custom.map((section, index) => (
        <InfiniteScrollingCollectionList
          key={`${section.title ?? "section"}-${index}`}
          title={t(section.title || `section-${index}`)}
          queryKey={["home", "custom", String(index), section.title ?? null]}
          queryFn={({ pageParam = 0 }) =>
            fetchCustomHomeSection(api, {
              section,
              index,
              userId,
              pageParam,
              pageSize: CUSTOM_PAGE_SIZE,
            })
          }
          orientation={section.orientation || "vertical"}
          pageSize={CUSTOM_PAGE_SIZE}
          hideIfEmpty
          enabled={enabled}
        />
      ))}
      {settings.streamyStatsMovieRecommendations ? (
        <StreamystatsRecommendations
          title={t("home.settings.plugins.streamystats.recommended_movies")}
          type='Movie'
          enabled={enabled}
        />
      ) : null}
      {settings.streamyStatsSeriesRecommendations ? (
        <StreamystatsRecommendations
          title={t("home.settings.plugins.streamystats.recommended_series")}
          type='Series'
          enabled={enabled}
        />
      ) : null}
      {settings.streamyStatsPromotedWatchlists ? (
        <StreamystatsPromotedWatchlists enabled={enabled} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  extras: { gap: 16, paddingTop: 26 },
});
