import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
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
import { Loader } from "@/components/Loader";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { usePlayButtonPress } from "@/components/PlayButton";
import { Ratings } from "@/components/Ratings";
import { SimilarItems } from "@/components/SimilarItems";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { UnitSeparator } from "@/design/components/UnitRow";
import { aspect, layout, sizes } from "@/design/space";
import { ItemPeopleSections } from "@/features/detail/ItemPeopleSections";
import { seasonIndexAtom } from "@/features/detail/seasonIndex";
import { useSeriesQueries } from "@/features/detail/useSeriesQueries";
import { usePlaysOn } from "@/features/remote/usePlaysOn";
import { useRequestSheet } from "@/features/search/useRequestSheet";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import useDefaultPlaySettings from "@/hooks/useDefaultPlaySettings";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useFavorite } from "@/hooks/useFavorite";
import { useLeaveWhenGone } from "@/hooks/useLeaveWhenGone";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { apiAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { seasonLabel } from "@/utils/seasonLabel";
import { type DetailAction, DetailActions } from "../DetailActions";
import { DetailHero } from "../DetailHero";
import { DetailLoadFailed } from "../DetailLoadFailed";
import { DetailOverview } from "../DetailOverview";
import { DetailPage } from "../DetailPage";
import { DetailPrimary } from "../DetailPrimary";
import { DetailSkeleton } from "../DetailSkeleton";
import { DetailTop } from "../DetailTop";
import { UnitsHeader } from "../UnitsHeader";
import { useDetailHeader } from "../useDetailHeader";
import { useDetailRefresh } from "../useDetailRefresh";
import { EpisodeRow } from "./EpisodeRow";
import { heroImages } from "./images";
import {
  playText,
  seriesProgress,
  videoEyebrow,
  videoMeta,
} from "./presentation";
import { useHeldPress } from "./useHeldPress";
import { useSeasonEpisodes } from "./useSeasonEpisodes";
import { useSeriesRequest } from "./useSeriesRequest";
import { useShowPlayTarget } from "./useShowPlayTarget";
import { useVideoHeaderActions } from "./useVideoHeaderActions";
import { useVideoMore } from "./useVideoMore";
import { VideoBatchDownloadControl } from "./VideoDownload";

/** Online, or from Downloads built from the downloaded episodes. TV has its own page. */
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
  const { item, allEpisodes, filesSettled, failed, retry } = useSeriesQueries(
    seriesId,
    isOffline,
  );

  // Offline, the show is only its downloaded episodes: with none left, go back.
  useLeaveWhenGone(isOffline && item === null);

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
          filesSettled={filesSettled}
          requestedSeason={requested}
          offline={isOffline}
        />
      ) : (
        <ShowPending failed={failed} onRetry={retry} />
      )}
    </OfflineModeProvider>
  );
}

/** Before the show is in. Sets the header itself: `ShowDetail` sets its own. */
function ShowPending({
  failed,
  onRetry,
}: {
  failed: boolean;
  onRetry: () => void;
}) {
  useDetailHeader(null);
  if (failed) return <DetailLoadFailed onRetry={onRetry} />;
  if (Platform.OS === "web") return <DetailSkeleton />;
  return (
    <View style={styles.loading}>
      <Loader />
    </View>
  );
}

function ShowDetail({
  item,
  allEpisodes,
  filesSettled,
  requestedSeason,
  offline,
}: {
  item: BaseItemDto;
  allEpisodes: BaseItemDto[] | undefined;
  filesSettled: boolean;
  requestedSeason?: number;
  offline: boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const { width: windowWidth } = useWindowDimensions();
  const { settings } = useSettings();
  const [, setRemembered] = useAtom(seasonIndexAtom);
  const { isFavorite, toggleFavorite } = useFavorite(item);
  const markShow = useMarkAsPlayed([item]);
  const { availabilityLabel } = useEpisodeAirLabels();
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);

  // A link to a season (a Season card, Downloads) opens on it, once per
  // link, and only if the show has that season.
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

  const { target, settled } = useShowPlayTarget(item, allEpisodes, offline);
  const { seasons, season, select, episodes, state, refetch } =
    useSeasonEpisodes(item, {
      isOffline: offline,
      allEpisodes,
      wantedSeason: requestedSeason ?? target?.ParentIndexNumber ?? undefined,
      // Waits for Next Up too, so the page opens on the season Play is in.
      ready: requestedSeason !== undefined || settled,
    });

  // Same resume, downloaded-copy and Chromecast questions as the episode's page.
  // The season's list usually has the target's file and tracks before the whole show's does.
  const playItem = useMemo(() => {
    if (!target || target.MediaSources) return target;
    const listed = episodes?.find((e) => e.Id === target.Id && e.MediaSources);
    return listed ? { ...listed, UserData: target.UserData } : target;
  }, [target, episodes]);
  const defaults = useDefaultPlaySettings(playItem ?? null, settings);
  const playsOn = usePlaysOn();
  const selectedOptions = useMemo(
    () => ({
      bitrate: defaults.defaultBitrate,
      mediaSource: defaults.defaultMediaSource ?? undefined,
      audioIndex: defaults.defaultAudioIndex,
      subtitleIndex: defaults.defaultSubtitleIndex ?? -1,
    }),
    [defaults],
  );
  const play = useHeldPress(
    usePlayButtonPress(playItem, selectedOptions),
    Boolean(playItem?.MediaSources) || filesSettled,
  );

  const seasonName = season
    ? seasonLabel(t, season.Name, season.IndexNumber ?? season.Name)
    : undefined;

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
    groupItems: allEpisodes,
    onRequestMore: requestTarget ? requestMore : undefined,
  });

  const hasEpisodes = !offline && Boolean(allEpisodes?.length);
  const { onScroll, onTitleLayout } = useVideoHeaderActions({
    items: allEpisodes,
    title: item.Name,
    cast: hasEpisodes,
    syncPlay: hasEpisodes,
  });

  const refreshControl = useDetailRefresh(
    ["series", "AllEpisodes", "nextUp", "seasons", "episodes"].map((name) => [
      name,
      item.Id,
    ]),
    offline,
  );

  const images = heroImages(api, item, offline, windowWidth);
  const primary = target ? playText(t, target, { forSeries: true }) : undefined;
  const progress = seriesProgress(t, allEpisodes);
  const showPlayed = Boolean(item.UserData?.Played);

  const actions: DetailAction[] = [];
  if (!offline && allEpisodes && allEpisodes.length > 0) {
    actions.push({
      key: "download",
      label: t("adafin.detail.download"),
      control: (cell) => (
        <VideoBatchDownloadControl
          cell={cell}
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
              kind='show'
              eyebrow={videoEyebrow(t, item)}
              title={item.Name ?? ""}
              onTitleLayout={onTitleLayout}
              meta={videoMeta(t, item, seasons.length || undefined)}
            />
          }
          primary={
            <DetailPrimary
              label={primary?.label}
              icon='play'
              onPress={target ? play : undefined}
              playsOn={playsOn}
              progressLine={progress.line}
              progressSide={primary?.side}
              fraction={progress.fraction}
            />
          }
          actions={<DetailActions actions={actions} />}
          overview={<DetailOverview text={item.Overview} />}
          ratings={
            offline ? null : (
              <View style={styles.ratings}>
                <Ratings item={item} hideOfficialRating />
              </View>
            )
          }
        />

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
        ) : state === "failed" && episodeCount === 0 ? (
          <View style={styles.failed}>
            <TideText variant='secondary' color='text2'>
              {t("item_card.episodes_load_failed")}
            </TideText>
            <Button
              variant='secondary'
              label={t("home.retry")}
              onPress={refetch}
            />
          </View>
        ) : episodeCount === 0 ? (
          <TideText variant='secondary' color='text2' style={styles.empty}>
            {t("item_card.no_episodes_for_this_season")}
          </TideText>
        ) : (
          episodes?.map((episode, index) => (
            <View key={episode.Id ?? index}>
              {index > 0 && Platform.OS !== "web" ? <UnitSeparator /> : null}
              <EpisodeRow
                episode={episode}
                allEpisodes={allEpisodes}
                unavailable={availabilityLabel(episode)}
                offline={offline}
              />
            </View>
          ))
        )}

        {!offline ? (
          <View style={styles.extras}>
            <ItemPeopleSections item={item} />
            <SimilarItems item={item} className='mt-4' />
          </View>
        ) : null}
      </ScrollView>
      {more.overlays}
      {requestSheet}
    </DetailPage>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  ratings: { paddingHorizontal: layout.screenMargin, paddingTop: 16 },
  unitsLoading: {
    minHeight: (sizes.unitThumbWidth / aspect.landscape) * 3,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { paddingHorizontal: layout.screenMargin, paddingVertical: 12 },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 12,
  },
  extras: { paddingTop: layout.sectionGapAbove },
});
