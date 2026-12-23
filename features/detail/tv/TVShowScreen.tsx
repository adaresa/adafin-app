import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import { TVMessage } from "@/components/tv/TVMessage";
import { TVPill } from "@/components/tv/TVPill";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { seasonIndexAtom } from "@/features/detail/SeasonPicker";
import { useSeriesQueries } from "@/features/detail/useSeriesQueries";
import {
  playText,
  seriesProgress,
  videoEyebrow,
  videoMeta,
} from "@/features/detail/video/presentation";
import { useSeasonEpisodes } from "@/features/detail/video/useSeasonEpisodes";
import { useShowPlayTarget } from "@/features/detail/video/useShowPlayTarget";
import { useSeerrSeriesRequest } from "@/features/seerr/useSeerrSeriesRequest";
import useRouter from "@/hooks/useAppRouter";
import { useLeaveWhenGone } from "@/hooks/useLeaveWhenGone";
import { useTVThemeMusic } from "@/hooks/useTVThemeMusic";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { apiAtom } from "@/utils/atoms/api";
import { seasonLabel } from "@/utils/seasonLabel";
import { ratingLabels } from "./ratingLabels";
import { TVDetailPage, TVDetailSkeleton } from "./TVDetailPage";
import { TVDetailSections } from "./TVDetailSections";
import { TVEpisodeRow } from "./TVEpisodeRow";
import { TVFavoritePill } from "./TVFavoritePill";
import { TVSeasonPills } from "./TVSeasonPills";
import { tvDetailImages } from "./tvDetailImages";
import { useTVDetailMore } from "./useTVDetailMenus";
import { useTVEpisodeMenu } from "./useTVEpisodeMenu";
import { useTVPlayEpisode } from "./useTVPlayEpisode";

/** A show on the TV: what to play next, its seasons, and their episodes. */
export function TVShowScreen() {
  const { t } = useTranslation();
  const { id, seasonIndex, offline } = useLocalSearchParams<{
    id: string;
    seasonIndex?: string;
    offline?: string;
  }>();
  const isOffline = offline === "true";
  const { item, allEpisodes, episodesWithFiles, failed, retry } =
    useSeriesQueries(id, isOffline);

  // Offline, the show is only its downloaded episodes: with none left, go back.
  useLeaveWhenGone(isOffline && item === null);

  // The show is gone from the server, or this user may not see it.
  const gone = !isOffline && item === null;
  if (!item && (failed || gone)) {
    return (
      <TVMessage
        title={t("item_card.could_not_load_item")}
        message={t("adafin.detail.load_failed_message")}
        action={{
          label: t("home.retry"),
          icon: "restart",
          hasTVPreferredFocus: true,
          onPress: retry,
        }}
      />
    );
  }
  if (!item) return <TVDetailSkeleton />;

  const wanted = seasonIndex === undefined ? Number.NaN : Number(seasonIndex);
  return (
    <OfflineModeProvider isOffline={isOffline}>
      <TVShow
        item={item}
        allEpisodes={allEpisodes}
        episodesWithFiles={episodesWithFiles}
        requestedSeason={Number.isFinite(wanted) ? wanted : undefined}
        offline={isOffline}
      />
    </OfflineModeProvider>
  );
}

function TVShow({
  item,
  allEpisodes,
  episodesWithFiles,
  requestedSeason,
  offline,
}: {
  item: BaseItemDto;
  allEpisodes: BaseItemDto[] | undefined;
  episodesWithFiles: BaseItemDto[] | undefined;
  requestedSeason?: number;
  offline: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const window = useWindowDimensions();
  useTVThemeMusic(item.Id);
  useRequestedSeason(item.Id, allEpisodes, requestedSeason);

  const { target, settled } = useShowPlayTarget(item, allEpisodes, offline);
  const { seasons, season, select, episodes, state, refetch } =
    useSeasonEpisodes(item, {
      isOffline: offline,
      allEpisodes,
      wantedSeason: requestedSeason ?? target?.ParentIndexNumber ?? undefined,
      // Waits for Next Up too, so the page opens on the season Play is in.
      ready: requestedSeason !== undefined || settled,
    });
  const seasonName = season
    ? seasonLabel(t, season.Name, season.IndexNumber ?? season.Name)
    : undefined;

  const openMore = useTVDetailMore({
    item,
    playedItem: item,
    groupItems: allEpisodes,
    allEpisodes: episodesWithFiles,
    season:
      seasonName && episodes?.length
        ? { name: seasonName, episodes }
        : undefined,
    onRequestMore: useSeerrSeriesRequest(item),
  });

  const play = useTVPlayEpisode();
  const openEpisode = useCallback(
    (episode: BaseItemDto) =>
      router.push({
        pathname: "/items/page",
        params: {
          id: episode.Id ?? "",
          ...(offline ? { offline: "true" } : null),
        },
      }),
    [router, offline],
  );
  const pressEpisode = useCallback(
    (episode: BaseItemDto) =>
      episode.LocationType === "Virtual" ? openEpisode(episode) : play(episode),
    [openEpisode, play],
  );
  const episodeMenu = useTVEpisodeMenu({ allEpisodes, onOpen: openEpisode });

  const progress = seriesProgress(t, allEpisodes);
  const primary = target ? playText(t, target, { forSeries: true }) : undefined;
  // Until the episode is known the button holds its place, and the focus.
  const hasPlay = Boolean(target) || !settled;

  return (
    <TVDetailPage
      {...tvDetailImages(api, item, window)}
      eyebrow={videoEyebrow(t, item)}
      title={item.Name ?? ""}
      meta={[
        ...videoMeta(t, item, seasons.length || undefined),
        ...ratingLabels(item),
      ]}
      progress={
        progress.fraction
          ? { fraction: progress.fraction, line: progress.line }
          : undefined
      }
      overview={item.Overview}
      actions={
        <>
          {hasPlay ? (
            <TVPill
              look='primary'
              icon='play'
              label={primary?.label ?? t("adafin.detail.play")}
              onPress={() => target && play(target)}
              hasTVPreferredFocus
            />
          ) : null}
          {!offline ? (
            <TVFavoritePill item={item} hasTVPreferredFocus={!hasPlay} />
          ) : null}
          <TVPill
            icon='more'
            label={t("adafin.detail.more_action")}
            onPress={openMore}
          />
        </>
      }
    >
      <View {...TV_SNAP_ROW}>
        {seasons.length > 1 ? (
          <TVSeasonPills
            seasons={seasons}
            selected={season}
            onSelect={select}
          />
        ) : (
          <TVSectionTitle>
            {seasonName ?? t("item_card.seasons")}
          </TVSectionTitle>
        )}
        {state === "failed" && !episodes?.length ? (
          <TVPill
            icon='restart'
            label={t("item_card.episodes_load_failed")}
            onPress={refetch}
          />
        ) : (
          <TVEpisodeRow
            // Another season starts from its own first card.
            key={season?.Id}
            // The row opens on the episode to watch next, once that is known.
            episodes={settled ? (episodes ?? []) : []}
            startId={target?.Id}
            loading={!settled || state === "loading"}
            emptyText={t("item_card.no_episodes_for_this_season")}
            onPress={pressEpisode}
            onLongPress={episodeMenu}
          />
        )}
      </View>
      <TVDetailSections item={item} />
    </TVDetailPage>
  );
}

/** A link to a season opens on it: once per link, and only if the show has that season. */
function useRequestedSeason(
  seriesId: string | undefined,
  allEpisodes: BaseItemDto[] | undefined,
  requested: number | undefined,
) {
  const setRemembered = useSetAtom(seasonIndexAtom);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (requested === undefined || !seriesId || !allEpisodes) return;
    const key = `${seriesId}:${requested}`;
    if (handled.current === key) return;
    handled.current = key;
    if (!allEpisodes.some((e) => e.ParentIndexNumber === requested)) return;
    setRemembered((state) =>
      state[seriesId] === requested
        ? state
        : { ...state, [seriesId]: requested },
    );
  }, [allEpisodes, requested, seriesId, setRemembered]);
}
