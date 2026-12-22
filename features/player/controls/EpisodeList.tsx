import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { Chip } from "@/design/components/Chip";
import { ProgressOverlay } from "@/design/components/cardParts";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import type { SeasonIndexState } from "@/features/detail/SeasonDropdown";
import {
  getDownloadedEpisodesForSeason,
  getDownloadedSeasonNumbers,
} from "@/features/downloads/offline-series";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { seasonLabel } from "@/utils/seasonLabel";
import { listStart } from "./panels/listStart";
import { usePanelEndPadding } from "./panels/PlayerPanel";

type Props = {
  item: BaseItemDto;
  goToItem: (item: BaseItemDto) => void;
};

export const seasonIndexAtom = atom<SeasonIndexState>({});

const THUMB_WIDTH = 124;
const THUMB_HEIGHT = (THUMB_WIDTH * 9) / 16;
const ROW_PADDING = 10;
/** A title, its runtime and three lines of overview. */
const TEXT_HEIGHT = 19 + 3 + 17 + 4 + 3 * 16;

/** The show's episodes, in a panel beside the video it is playing. */
export const EpisodeList: React.FC<Props> = ({ item, goToItem }) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [seasonIndexState, setSeasonIndexState] = useAtom(seasonIndexAtom);
  const isOffline = useOfflineMode();
  const { t } = useTranslation();
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const end = usePanelEndPadding();

  const pickSeason = useCallback(
    (index: number | null | undefined) =>
      setSeasonIndexState((prev) => ({
        ...prev,
        [item.ParentId ?? ""]: index,
      })),
    [item.ParentId, setSeasonIndexState],
  );

  // Opens on the season that is playing, whatever was looked at last time.
  useEffect(() => {
    if (item.SeriesId) pickSeason(item.ParentIndexNumber ?? 0);
  }, []);

  // The live downloads DB, not the provider's snapshot, which lags the
  // ["episodes"]/["seasons"] invalidation after a progress write.
  const { getDownloadedItems } = useDownload();

  const seasonIndex = seasonIndexState[item.ParentId ?? ""];

  const { data: seasons, isError: seasonsFailed } = useQuery({
    queryKey: ["seasons", item.SeriesId],
    queryFn: async (): Promise<BaseItemDto[] | undefined> => {
      if (isOffline) {
        if (!item.SeriesId) return [];
        const seasonNumbers = getDownloadedSeasonNumbers(
          getDownloadedItems(),
          item.SeriesId,
        );
        // Unnamed: `seasonLabel` names them in the app's language.
        return seasonNumbers.map((seasonNumber) => ({
          Id: seasonNumber?.toString(),
          IndexNumber: seasonNumber,
          SeriesId: item.SeriesId,
        }));
      }

      if (!api || !user?.Id || !item.SeriesId) return [];
      const response = await getShowApi(api).getSeasons({
        seriesId: item.SeriesId,
        userId: user.Id,
        fields: [
          "ItemCounts",
          "PrimaryImageAspectRatio",
          "CanDelete",
          "MediaSourceCount",
        ],
      });
      return response.data.Items;
    },
    enabled: isOffline
      ? !!item.SeriesId
      : !!api && !!user?.Id && !!item.SeasonId,
  });

  const seasonsInOrder = useMemo(
    () =>
      [...(seasons ?? [])].sort(
        (a, b) => Number(a.IndexNumber) - Number(b.IndexNumber),
      ),
    [seasons],
  );

  const selectedSeasonId: string | null = useMemo(
    () =>
      seasons
        ?.find((season) => season.IndexNumber === seasonIndex)
        ?.Id?.toString() || null,
    [seasons, seasonIndex],
  );

  // An episode without a season number: the first season rather than nothing.
  useEffect(() => {
    if (seasonsInOrder.length > 0 && !selectedSeasonId) {
      pickSeason(seasonsInOrder[0].IndexNumber);
    }
  }, [seasonsInOrder, selectedSeasonId, pickSeason]);

  const {
    data: episodes,
    isLoading: episodesLoading,
    isError: episodesFailed,
  } = useQuery({
    queryKey: ["episodes", item.SeriesId, selectedSeasonId],
    queryFn: async () => {
      if (isOffline) {
        if (!item.SeriesId || typeof seasonIndex !== "number") return [];
        return getDownloadedEpisodesForSeason(
          getDownloadedItems(),
          item.SeriesId,
          seasonIndex,
        );
      }
      if (!api || !user?.Id || !item.Id || !selectedSeasonId) return [];
      const res = await getShowApi(api).getEpisodes({
        seriesId: item.SeriesId || "",
        userId: user.Id,
        seasonId: selectedSeasonId || undefined,
        enableUserData: true,
        fields: ["MediaSources", "MediaStreams", "Overview"],
      });

      return res.data.Items;
    },
    enabled: !!api && !!user?.Id && !!selectedSeasonId,
  });

  const queryClient = useQueryClient();
  useEffect(() => {
    if (isOffline) return;

    for (const e of episodes || []) {
      queryClient.prefetchQuery({
        queryKey: ["item", e.Id],
        queryFn: async () => {
          if (!e.Id) return;
          const res = await getUserItemData({
            api,
            userId: user?.Id,
            itemId: e.Id,
          });
          return res;
        },
        staleTime: 60 * 5 * 1000,
      });
    }
  }, [episodes, isOffline]);

  const rowHeight =
    ROW_PADDING * 2 +
    Math.max(THUMB_HEIGHT, TEXT_HEIGHT * Math.max(1, fontScale));
  const currentIndex = Math.max(
    0,
    (episodes ?? []).findIndex((episode) => episode.Id === item.Id),
  );

  return (
    <View style={styles.fill}>
      {seasonsInOrder.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.seasons}
          contentContainerStyle={styles.seasonsContent}
        >
          {seasonsInOrder.map((season) => (
            <Chip
              key={season.Id}
              label={seasonLabel(t, season.Name, season.IndexNumber)}
              selected={season.IndexNumber === seasonIndex}
              onPress={() => pickSeason(season.IndexNumber)}
            />
          ))}
        </ScrollView>
      ) : null}
      {!episodes && (seasonsFailed || episodesFailed) ? (
        <View style={styles.loading}>
          <TideText variant='bodySmall' color='text2'>
            {t("item_card.episodes_load_failed")}
          </TideText>
        </View>
      ) : !episodes || episodesLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={tide.text} />
        </View>
      ) : (
        <FlatList
          // A new season opens at its own start, or at the one playing.
          key={selectedSeasonId}
          data={episodes}
          keyExtractor={(episode) => episode.Id ?? ""}
          initialNumToRender={6}
          {...listStart({
            index: currentIndex,
            count: episodes.length,
            rowHeight,
            windowHeight,
          })}
          getItemLayout={(_, index) => ({
            length: rowHeight,
            offset: rowHeight * index,
            index,
          })}
          contentContainerStyle={{ paddingBottom: end }}
          renderItem={({ item: episode }) => (
            <EpisodeRow
              episode={episode}
              height={rowHeight}
              current={episode.Id === item.Id}
              onPress={goToItem}
            />
          )}
        />
      )}
    </View>
  );
};

const EpisodeRow = ({
  episode,
  height,
  current,
  onPress,
}: {
  episode: BaseItemDto;
  height: number;
  current: boolean;
  onPress: (episode: BaseItemDto) => void;
}) => {
  const [api] = useAtom(apiAtom);
  const { t } = useTranslation();
  const unit = useMemo(
    () => unitFromJellyfin(episode, { api, t, wideWidth: THUMB_WIDTH }),
    [episode, api, t],
  );
  if (!unit) return null;

  const detail = current
    ? t("player.now_watching")
    : [unit.detail, unit.statusLabel].filter(Boolean).join(" · ");

  return (
    <PressableScale
      highlight={tide.surface2}
      // The one playing has nowhere to go.
      onPress={current ? undefined : () => onPress(episode)}
      accessibilityRole='button'
      accessibilityLabel={unit.accessibilityLabel}
      accessibilityState={{ selected: current }}
      style={[styles.row, { height }]}
    >
      <View style={styles.thumb}>
        <CardImage image={unit.wide} placeholder={unit.rowTitle}>
          <ProgressOverlay card={unit} />
        </CardImage>
      </View>
      <View style={styles.text}>
        <TideText variant='rowTitle' numberOfLines={1}>
          {unit.rowTitle}
        </TideText>
        {detail ? (
          <TideText
            variant='secondary'
            color={current ? "accentText" : "text2"}
            numberOfLines={1}
            style={styles.detail}
          >
            {detail}
          </TideText>
        ) : null}
        {episode.Overview ? (
          <TideText
            variant='caption'
            color='text3'
            numberOfLines={3}
            style={styles.overview}
          >
            {episode.Overview}
          </TideText>
        ) : null}
      </View>
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  seasons: { flexGrow: 0 },
  seasonsContent: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 10,
  },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: ROW_PADDING,
    overflow: "hidden",
  },
  thumb: { width: THUMB_WIDTH },
  text: { flex: 1, minWidth: 0 },
  detail: { marginTop: 3 },
  overview: { marginTop: 4 },
});
