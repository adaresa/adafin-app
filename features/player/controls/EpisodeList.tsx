import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import { useEffect, useMemo } from "react";
import { TouchableOpacity, View } from "react-native";
import { buildItemCards, type CardData } from "@/components/cards/CardData";
import { CardRow } from "@/components/cards/CardRow";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import {
  SeasonDropdown,
  type SeasonIndexState,
} from "@/features/detail/SeasonDropdown";
import {
  getDownloadedEpisodesForSeason,
  getDownloadedSeasonNumbers,
} from "@/features/downloads/offline-series";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { runtimeTicksToSeconds } from "@/utils/time";
import { HEADER_LAYOUT, ICON_SIZES } from "./constants";

type Props = {
  item: BaseItemDto;
  close: () => void;
  goToItem: (item: BaseItemDto) => void;
};

export const seasonIndexAtom = atom<SeasonIndexState>({});

// Title, S:E, runtime and seven lines of overview; the row cannot measure it.
const FOOTER_HEIGHT = 190;

export const EpisodeList: React.FC<Props> = ({ item, close, goToItem }) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [seasonIndexState, setSeasonIndexState] = useAtom(seasonIndexAtom);
  const isOffline = useOfflineMode();
  const insets = useControlsSafeAreaInsets();

  useEffect(() => {
    if (item.SeriesId) {
      setSeasonIndexState((prev) => ({
        ...prev,
        [item.ParentId ?? ""]: item.ParentIndexNumber ?? 0,
      }));
    }
  }, []);

  // The live downloads DB, not the provider's snapshot, which lags the
  // ["episodes"]/["seasons"] invalidation after a progress write.
  const { getDownloadedItems } = useDownload();

  const seasonIndex = seasonIndexState[item.ParentId ?? ""];

  const { data: seasons } = useQuery({
    queryKey: ["seasons", item.SeriesId],
    queryFn: async () => {
      if (isOffline) {
        if (!item.SeriesId) return [];
        const seasonNumbers = getDownloadedSeasonNumbers(
          getDownloadedItems(),
          item.SeriesId,
        );
        // Unnamed: SeasonDropdown names them in the app's language.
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

  const selectedSeasonId: string | null = useMemo(
    () =>
      seasons
        ?.find((season: any) => season.IndexNumber === seasonIndex)
        ?.Id?.toString() || null,
    [seasons, seasonIndex],
  );

  const { data: episodes, isLoading: episodesLoading } = useQuery({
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

  const episodeById = useMemo(
    () => new Map((episodes ?? []).map((e: BaseItemDto) => [e.Id, e])),
    [episodes],
  );

  const episodeCards = useMemo(() => {
    const base = buildItemCards(episodes ?? [], {
      api,
      kind: "wide",
      useEpisodePoster: true,
      selectedId: item.Id,
    });
    return base.map((card) => ({
      ...card,
      detail: runtimeTicksToSeconds(episodeById.get(card.id)?.RunTimeTicks),
    }));
  }, [episodes, api, item.Id, episodeById]);

  const slots = useMemo(
    () => ({
      overlay: (card: CardData) =>
        card.id === item.Id ? null : (
          <View
            pointerEvents='none'
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name='play-circle' size={40} color='white' />
          </View>
        ),
      footer: (card: CardData) => {
        const overview = episodeById.get(card.id)?.Overview;
        if (!overview) return null;
        return (
          <Text numberOfLines={7} className='text-xs text-neutral-500 mt-1'>
            {overview}
          </Text>
        );
      },
    }),
    [episodeById, item.Id],
  );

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

  return (
    <View
      style={{
        position: "absolute",
        backgroundColor: "black",
        height: "100%",
        width: "100%",
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View
        style={{ padding: HEADER_LAYOUT.CONTAINER_PADDING }}
        className='flex-row items-center z-10'
      >
        {seasons && seasons.length > 0 && !episodesLoading && episodes && (
          <SeasonDropdown
            item={item}
            seasons={seasons}
            state={seasonIndexState}
            onSelect={(season) => {
              setSeasonIndexState((prev) => ({
                ...prev,
                [item.ParentId ?? ""]: season.IndexNumber,
              }));
            }}
          />
        )}
        <TouchableOpacity
          onPress={async () => {
            close();
          }}
          className='aspect-square flex flex-col rounded-xl items-center justify-center p-2 ml-auto'
        >
          <Ionicons name='close' size={ICON_SIZES.HEADER} color='white' />
        </TouchableOpacity>
      </View>

      {!episodes || episodesLoading ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <Loader />
        </View>
      ) : (
        <CardRow
          items={episodes}
          kind='wide'
          useEpisodePoster
          cards={episodeCards}
          selectedId={item.Id}
          scrollToId={item.Id}
          textPlacement='below'
          slots={slots}
          footerHeight={FOOTER_HEIGHT}
          // setParams, not the shared navigation: the MPV surface must not remount.
          onPressItem={goToItem}
        />
      )}
    </View>
  );
};
