import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TideText } from "@/adafin/design/components/TideText";
import { UnitSeparator } from "@/adafin/design/components/UnitRow";
import { aspect, layout, sizes } from "@/adafin/design/space";
import { useRequestSheet } from "@/adafin/search/useRequestSheet";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { ItemPeopleSections } from "@/components/item/ItemPeopleSections";
import { Loader } from "@/components/Loader";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { usePlayButtonPress } from "@/components/PlayButton";
import { Ratings } from "@/components/Ratings";
import { SimilarItems } from "@/components/SimilarItems";
import { seasonIndexAtom } from "@/components/series/SeasonPicker";
import { useSeriesQueries } from "@/components/series/useSeriesQueries";
import { SyncPlayButton } from "@/components/syncplay/SyncPlayButton";
import useDefaultPlaySettings from "@/hooks/useDefaultPlaySettings";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useFavorite } from "@/hooks/useFavorite";
import { useLeaveWhenGone } from "@/hooks/useLeaveWhenGone";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { seasonLabel } from "@/utils/seasonLabel";
import { getSeriesPlaybackTarget } from "@/utils/seriesPlaybackTarget";
import { type DetailAction, DetailActions } from "../DetailActions";
import { DetailHero } from "../DetailHero";
import { DetailOverview } from "../DetailOverview";
import { DetailPrimary } from "../DetailPrimary";
import { UnitsHeader } from "../UnitsHeader";
import { useDetailHeader } from "../useDetailHeader";
import { EpisodeRow } from "./EpisodeRow";
import { heroImages } from "./images";
import {
  playText,
  seriesProgress,
  videoEyebrow,
  videoMeta,
} from "./presentation";
import { showPlayTarget } from "./seasons";
import { useSeasonEpisodes } from "./useSeasonEpisodes";
import { useSeriesRequest } from "./useSeriesRequest";
import { useVideoMore } from "./useVideoMore";
import { VideoBatchDownloadControl } from "./VideoDownload";

// Cast is off on TV, and TV never draws this page.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

/**
 * A show's page on the detail template (design brief §4.4; mockup A "Show
 * detail"): the hero, Resume or Play on the episode upstream's series Play
 * targets, the actions row, the overview, the season's episodes under a
 * season picker, then cast and similar shows. Online or, from Downloads,
 * built from the downloaded episodes. TV keeps upstream's page.
 */
export function ShowDetailScreen() {
  const {
    id: seriesId,
    seasonIndex,
    offline: offlineParam,
  } = useLocalSearchParams<{
    id: string;
    seasonIndex?: string;
    offline?: string;
  }>();
  const isOffline = offlineParam === "true";
  const { item, allEpisodes } = useSeriesQueries(seriesId, isOffline);

  // Offline, the show is only its downloaded episodes: once the last one is
  // deleted there is nothing left, so go back (upstream's page does too).
  useLeaveWhenGone(isOffline && item === null);
  useDetailHeader();

  const requested = useMemo(() => {
    if (seasonIndex === undefined) return undefined;
    const number = Number(seasonIndex);
    return Number.isFinite(number) ? number : undefined;
  }, [seasonIndex]);

  return (
    <OfflineModeProvider isOffline={isOffline}>
      {item ? (
        <ShowDetail
          item={item}
          allEpisodes={allEpisodes}
          requestedSeason={requested}
          offline={isOffline}
        />
      ) : (
        <View style={styles.loading}>
          <Loader />
        </View>
      )}
    </OfflineModeProvider>
  );
}

function ShowDetail({
  item,
  allEpisodes,
  requestedSeason,
  offline,
}: {
  item: BaseItemDto;
  allEpisodes: BaseItemDto[] | undefined;
  requestedSeason?: number;
  offline: boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { settings } = useSettings();
  const [, setRemembered] = useAtom(seasonIndexAtom);
  const { isFavorite, toggleFavorite } = useFavorite(item);
  const markShow = useMarkAsPlayed([item]);
  const { availabilityLabel } = useEpisodeAirLabels();
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);

  // A link to a season (a Season card, Downloads) opens on it, once per
  // link, and only if the show has that season: upstream's rule.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (requestedSeason === undefined || !item.Id) return;
    if (allEpisodes === undefined) return;
    const key = `${item.Id}:${requestedSeason}`;
    if (handled.current === key) return;
    handled.current = key;
    if (!allEpisodes.some((e) => e.ParentIndexNumber === requestedSeason)) {
      return;
    }
    setRemembered((state) =>
      state[item.Id!] === requestedSeason
        ? state
        : { ...state, [item.Id!]: requestedSeason },
    );
  }, [allEpisodes, requestedSeason, item.Id, setRemembered]);

  // Next Up, under upstream's Next up row's key: the episode after the last
  // one watched, which the first unwatched is not once a season is skipped.
  const nextUp = useQuery({
    queryKey: ["nextUp", item.Id],
    queryFn: async () => {
      if (!api || !item.Id) return null;
      return (
        await getShowApi(api).getNextUp({
          userId: user?.Id,
          seriesId: item.Id,
          fields: ["MediaSourceCount"],
          limit: 10,
        })
      ).data.Items;
    },
    enabled: !offline && !!api && !!item.Id && !!user?.Id,
    staleTime: 0,
  });
  const nextUpId = offline ? undefined : nextUp.data?.[0]?.Id;
  const target = useMemo(
    () => showPlayTarget(allEpisodes ?? [], nextUpId, getSeriesPlaybackTarget),
    [allEpisodes, nextUpId],
  );
  const { seasons, season, select, episodes, state } = useSeasonEpisodes(item, {
    isOffline: offline,
    wantedSeason: requestedSeason ?? target?.ParentIndexNumber ?? undefined,
    // Waits for Next Up too, so the page opens on the season Play is in.
    ready:
      requestedSeason !== undefined ||
      (allEpisodes !== undefined && (offline || !nextUp.isPending)),
  });

  // Play starts the target episode with the settings' default tracks, the
  // resume, downloaded-copy and Chromecast questions as the episode's page.
  const defaults = useDefaultPlaySettings(target ?? null, settings);
  const selectedOptions = useMemo(
    () => ({
      bitrate: defaults.defaultBitrate,
      mediaSource: defaults.defaultMediaSource ?? undefined,
      audioIndex: defaults.defaultAudioIndex,
      subtitleIndex: defaults.defaultSubtitleIndex ?? -1,
    }),
    [defaults],
  );
  const play = usePlayButtonPress(target, selectedOptions);

  const seasonName = season
    ? seasonLabel(t, season.Name, season.IndexNumber ?? season.Name)
    : undefined;

  // Upstream's "Request more" (#2406) opens M13's request sheet in place
  // of its jump to the Seerr page.
  const requestTarget = useSeriesRequest(item, offline);
  const { open: openRequest, sheet: requestSheet } = useRequestSheet();
  const requestMore = useCallback(() => {
    if (requestTarget) openRequest(requestTarget);
  }, [requestTarget, openRequest]);

  const more = useVideoMore({
    item,
    season:
      seasonName && episodes?.length
        ? { name: seasonName, episodes }
        : undefined,
    allEpisodes,
    onRequestMore: requestTarget ? requestMore : undefined,
  });

  const headerRight = useCallback(
    () =>
      offline || !allEpisodes?.length ? null : (
        <HeaderButtonGroup>
          {Chromecast ? <Chromecast.Chromecast /> : null}
          <SyncPlayButton items={allEpisodes} title={item.Name} />
        </HeaderButtonGroup>
      ),
    [offline, allEpisodes, item.Name],
  );
  useDetailHeader(headerRight);

  const images = heroImages(api, item, offline, windowWidth);
  const primary = target ? playText(t, target, { forSeries: true }) : undefined;
  const progress = seriesProgress(t, allEpisodes);
  const showPlayed = Boolean(item.UserData?.Played);

  const actions: DetailAction[] = [];
  if (!offline && allEpisodes && allEpisodes.length > 0) {
    actions.push({
      key: "download",
      label: t("adafin.detail.download"),
      control: (
        <VideoBatchDownloadControl
          items={allEpisodes}
          title={t("item_card.download.download_series")}
        />
      ),
    });
  }
  if (!offline) {
    actions.push(
      {
        key: "watched",
        label: t("adafin.media.watched"),
        icon: showPlayed ? "watchedFilled" : "watched",
        active: showPlayed,
        accessibilityLabel: showPlayed
          ? t("item_card.mark_unplayed")
          : t("item_card.mark_played"),
        onPress: () => void markShow(!showPlayed),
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

  const seasonGroups = useMemo(
    () => [
      {
        options: seasons.map((s) => ({
          type: "radio" as const,
          label: seasonLabel(t, s.Name, s.IndexNumber ?? s.Name),
          value: s.Id ?? s.IndexNumber,
          selected: s.Id === season?.Id,
          onPress: () => select(s),
        })),
      },
    ],
    [seasons, season?.Id, select, t],
  );

  const episodeCount = episodes?.length ?? 0;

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
          kind='show'
          eyebrow={videoEyebrow(t, item)}
          title={item.Name ?? ""}
          meta={videoMeta(t, item, seasons.length || undefined)}
        />
        <DetailPrimary
          label={primary?.label}
          icon='play'
          onPress={target ? play : undefined}
          progressLine={progress.line}
          progressSide={primary?.side}
          fraction={progress.fraction}
        />
        <DetailActions actions={actions} />
        <DetailOverview text={item.Overview} />
        {!offline ? (
          <View style={styles.ratings}>
            <Ratings item={item} />
          </View>
        ) : null}

        {seasons.length > 0 || state !== "ready" ? (
          <UnitsHeader
            title={seasonName ?? t("item_card.seasons")}
            onTitlePress={
              seasons.length > 1 ? () => setSeasonMenuOpen(true) : undefined
            }
            titleAccessibilityLabel={t("adafin.detail.season_picker", {
              season: seasonName ?? "",
            })}
            wrapTitle={
              seasons.length > 1
                ? (title) => (
                    <PlatformDropdown
                      groups={seasonGroups}
                      trigger={title}
                      title={t("item_card.seasons")}
                      open={seasonMenuOpen}
                      onOpenChange={setSeasonMenuOpen}
                    />
                  )
                : undefined
            }
            trailing={
              <>
                {episodeCount > 0 ? (
                  <TideText variant='secondary' color='text2' tabular>
                    {t("adafin.detail.episodes_count", { count: episodeCount })}
                  </TideText>
                ) : null}
                {!offline && episodes && episodeCount > 0 ? (
                  <VideoBatchDownloadControl
                    items={episodes}
                    title={t("item_card.download.download_season")}
                  />
                ) : null}
              </>
            }
          />
        ) : null}
        {state === "loading" ? (
          <View style={styles.unitsLoading} testID='season-episodes-loading'>
            <Loader />
          </View>
        ) : episodeCount === 0 ? (
          <TideText variant='secondary' color='text2' style={styles.empty}>
            {state === "failed"
              ? t("item_card.episodes_load_failed")
              : t("item_card.no_episodes_for_this_season")}
          </TideText>
        ) : (
          episodes?.map((episode, index) => (
            <View key={episode.Id ?? index}>
              {index > 0 ? <UnitSeparator /> : null}
              <EpisodeRow
                episode={episode}
                unavailable={availabilityLabel(episode)}
                offline={offline}
              />
            </View>
          ))
        )}

        {!offline ? (
          <View style={styles.extras}>
            <ItemPeopleSections item={item} />
            <SimilarItems item={item} />
          </View>
        ) : null}
      </ScrollView>
      {more.overlays}
      {requestSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  ratings: { paddingHorizontal: layout.screenMargin, paddingTop: 4 },
  unitsLoading: {
    minHeight: (sizes.unitThumbWidth / aspect.landscape) * 3,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { paddingHorizontal: layout.screenMargin, paddingVertical: 12 },
  extras: { paddingTop: layout.sectionGapAbove },
});
