import type {
  BaseItemDto,
  PlaybackProgressInfo,
} from "@jellyfin/sdk/lib/generated-client";
import {
  getSessionApi,
  getShowApi,
  getUserDataApi,
} from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useDownload } from "@/providers/DownloadProvider";
import { DownloadedItem } from "@/providers/Downloads/types";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { shuffleQueueAtom } from "@/utils/atoms/shuffleQueue";
import { markOfflineProgress } from "@/utils/offlineProgressQueue";
import { useNetworkStatus } from "./useNetworkStatus";

interface PlaybackManagerProps {
  item?: BaseItemDto | null;
  isOffline?: boolean;
  /** Whether the last downloaded episode may lead on to one that streams. */
  streamsAfterDownloads?: boolean;
}

const getOfflineAdjacentItems = (
  item: BaseItemDto,
  downloadedFiles: DownloadedItem[],
): BaseItemDto[] | null => {
  if (!item.SeriesId || !downloadedFiles) {
    return null;
  }

  const seriesEpisodes = downloadedFiles
    .filter((f) => f.item.SeriesId === item.SeriesId)
    .map((f) => f.item);

  seriesEpisodes.sort((a, b) => {
    if (a.ParentIndexNumber !== b.ParentIndexNumber) {
      return (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0);
    }
    return (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0);
  });

  const currentIndex = seriesEpisodes.findIndex((ep) => ep.Id === item.Id);

  if (currentIndex === -1) {
    return null;
  }

  const result: BaseItemDto[] = [];
  if (currentIndex > 0) {
    result.push(seriesEpisodes[currentIndex - 1]);
  }
  result.push(seriesEpisodes[currentIndex]);
  if (currentIndex < seriesEpisodes.length - 1) {
    result.push(seriesEpisodes[currentIndex + 1]);
  }
  return result;
};

/**
 * The LastPlayedDate each user's own save wrote into a download, by
 * `${userId}:${itemId}`. A failed report queues only a stamp its user wrote:
 * downloads carry no owner, and the offline sync takes a matching stamp as
 * proof of ownership. Module level: several managers report the same items.
 */
const ownSavedStamps = new Map<string, string>();

export const usePlaybackManager = ({
  item,
  isOffline = false,
  streamsAfterDownloads = false,
}: PlaybackManagerProps = {}) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const shuffleQueue = useAtomValue(shuffleQueueAtom);
  const { isConnected: isOnline, serverConnected } = useNetworkStatus();
  const queryClient = useQueryClient();
  const { getDownloadedItemById, updateDownloadedItem, getDownloadedItems } =
    useDownload();

  const neighboursQuery = (offline: boolean) => ({
    queryKey: ["adjacentItems", item?.Id, item?.SeriesId, offline],
    queryFn: async (): Promise<BaseItemDto[] | null> => {
      if (!item?.SeriesId) {
        return null;
      }

      if (offline) {
        return getOfflineAdjacentItems(item, getDownloadedItems() || []);
      }

      if (!api) {
        return null;
      }

      const res = await getShowApi(api).getEpisodes({
        seriesId: item.SeriesId,
        adjacentTo: item.Id,
        limit: 3,
        fields: ["MediaSources", "MediaStreams", "ParentId"],
      });

      return res.data.Items || null;
    },
    enabled:
      (offline || !!api) &&
      !!item?.Id &&
      !!item?.SeriesId &&
      (item?.Type === "Episode" || item?.Type === "Audio"),
    // The player page and its controls both ask for the neighbours.
    staleTime: 60 * 1000,
  });
  const { data: adjacentItems } = useQuery(neighboursQuery(isOffline));

  const continuesOnServer =
    isOffline &&
    streamsAfterDownloads &&
    isOnline &&
    serverConnected === true &&
    !!adjacentItems &&
    adjacentItems[adjacentItems.length - 1]?.Id === item?.Id;
  const serverQuery = neighboursQuery(false);
  const { data: serverNeighbours } = useQuery({
    ...serverQuery,
    enabled: continuesOnServer && serverQuery.enabled,
  });

  // A queue holding the current item gives prev/next; otherwise the adjacent
  // episodes do. A library queue holds movies, which belong to no series.
  const shuffleActive =
    !!shuffleQueue &&
    !!item?.Id &&
    shuffleQueue.items.some((e) => e.Id === item.Id);

  // `adjacentTo` does not always answer [prev, current, next]: at the first or
  // last episode the current one can sit at either end.
  const currentIndex = useMemo(
    () => adjacentItems?.findIndex((e) => e.Id === item?.Id) ?? -1,
    [adjacentItems, item],
  );

  const shuffleIndex = useMemo(
    () =>
      shuffleActive
        ? (shuffleQueue?.items.findIndex((e) => e.Id === item?.Id) ?? -1)
        : -1,
    [shuffleActive, shuffleQueue, item],
  );

  // Not a "Virtual" (missing) episode placeholder.
  const isNavigable = (episode?: BaseItemDto | null): episode is BaseItemDto =>
    !!episode && episode.Id !== item?.Id && episode.LocationType !== "Virtual";

  const previousItem = useMemo(() => {
    if (shuffleActive) {
      if (shuffleIndex <= 0) return null;
      const candidate = shuffleQueue?.items[shuffleIndex - 1];
      return isNavigable(candidate) ? candidate : null;
    }
    if (!adjacentItems || currentIndex <= 0) return null;
    const candidate = adjacentItems[currentIndex - 1];
    return isNavigable(candidate) ? candidate : null;
  }, [
    shuffleActive,
    shuffleQueue,
    shuffleIndex,
    adjacentItems,
    currentIndex,
    item,
  ]);

  const nextItem = useMemo(() => {
    if (shuffleActive) {
      if (shuffleIndex < 0) return null;
      const candidate = shuffleQueue?.items[shuffleIndex + 1];
      return isNavigable(candidate) ? candidate : null;
    }
    if (!adjacentItems || currentIndex < 0) return null;
    // Kept answers outlive the connection: only one that still holds counts.
    const onServer = continuesOnServer ? serverNeighbours : undefined;
    const candidate =
      adjacentItems[currentIndex + 1] ??
      onServer?.[onServer.findIndex((e) => e.Id === item?.Id) + 1];
    return isNavigable(candidate) ? candidate : null;
  }, [
    shuffleActive,
    shuffleQueue,
    shuffleIndex,
    adjacentItems,
    currentIndex,
    continuesOnServer,
    serverNeighbours,
    item,
  ]);

  /** Synchronous, so a caller that queues its server reports saves at once. */
  const saveLocalPlaybackProgress = (
    playbackProgressInfo: PlaybackProgressInfo,
  ) => {
    const positionTicks = playbackProgressInfo.PositionTicks || 0;
    const itemId = playbackProgressInfo.ItemId!;
    const localItem = getDownloadedItemById(itemId);

    if (localItem) {
      const runTimeTicks = localItem.item.RunTimeTicks ?? 0;
      const playedPercentage =
        runTimeTicks > 0 ? (positionTicks / runTimeTicks) * 100 : 0;

      const MINIMUM_PERCENTAGE = 5; // 5% minimum to save progress
      const PLAYED_THRESHOLD_PERCENTAGE = 90; // 90% to mark as played

      const isItemConsideredPlayed =
        playedPercentage > PLAYED_THRESHOLD_PERCENTAGE;
      const meetsMinimumPercentage = playedPercentage >= MINIMUM_PERCENTAGE;

      const shouldSaveProgress =
        meetsMinimumPercentage && !isItemConsideredPlayed;
      // A watched download re-opened for a moment stays watched, as in
      // Jellyfin 12; else the offline sync would un-mark it everywhere.
      if (localItem.item.UserData?.Played && !meetsMinimumPercentage) return;
      const lastPlayed = new Date().toISOString();

      updateDownloadedItem(itemId, {
        ...localItem,
        item: {
          ...localItem.item,
          UserData: {
            // SDK 1.0 requires Key; never sent to Jellyfin.
            Key: "",
            ...localItem.item.UserData,
            PlaybackPositionTicks:
              isItemConsideredPlayed || !shouldSaveProgress
                ? 0
                : Math.floor(positionTicks),
            Played: isItemConsideredPlayed,
            LastPlayedDate: lastPlayed,
            PlayedPercentage:
              isItemConsideredPlayed || !shouldSaveProgress
                ? 0
                : playedPercentage,
          },
        },
      });
      if (user?.Id) ownSavedStamps.set(`${user.Id}:${itemId}`, lastPlayed);
      // Queued for useOfflineProgressSync.
      if (user?.Id && (!isOnline || serverConnected !== true)) {
        markOfflineProgress(user.Id, itemId, lastPlayed);
      }
      queryClient.invalidateQueries({ queryKey: ["item", itemId] });
      queryClient.invalidateQueries({ queryKey: ["episodes"] });
    }
  };

  /** Never throws. */
  const reportRemotePlaybackProgress = async (
    playbackProgressInfo: PlaybackProgressInfo,
    signal?: AbortSignal,
  ) => {
    if (isOnline && api) {
      try {
        await getSessionApi(api).reportPlaybackProgress(
          { playbackProgressInfo },
          { signal },
        );
      } catch (error) {
        console.error("Failed to report playback progress", error);
        // Queued with the stamp this user's own save wrote, if it wrote one.
        const itemId = playbackProgressInfo.ItemId;
        const stamp =
          user?.Id && itemId
            ? ownSavedStamps.get(`${user.Id}:${itemId}`)
            : undefined;
        if (user?.Id && itemId && stamp && getDownloadedItemById(itemId)) {
          markOfflineProgress(user.Id, itemId, stamp);
        }
      }
    }
  };

  const reportPlaybackProgress = async (
    playbackProgressInfo: PlaybackProgressInfo,
  ) => {
    saveLocalPlaybackProgress(playbackProgressInfo);
    await reportRemotePlaybackProgress(playbackProgressInfo);
  };

  const setItemPlayed = async (itemId: string, played: boolean) => {
    const localItem = getDownloadedItemById(itemId);
    const lastPlayed = new Date().toISOString();

    if (localItem) {
      updateDownloadedItem(itemId, {
        ...localItem,
        item: {
          ...localItem.item,
          UserData: {
            Key: "",
            ...localItem.item.UserData,
            Played: played,
            PlaybackPositionTicks: 0,
            PlayedPercentage: 0,
            LastPlayedDate: lastPlayed,
          },
        },
      });
      // Queued for useOfflineProgressSync.
      if (user?.Id && (!isOnline || serverConnected !== true)) {
        markOfflineProgress(user.Id, itemId, lastPlayed);
      }
      queryClient.invalidateQueries({ queryKey: ["item", itemId] });
      queryClient.invalidateQueries({ queryKey: ["episodes"] });
    }

    if (isOnline && api && user) {
      try {
        const userDataApi = getUserDataApi(api);
        await (played
          ? userDataApi.markPlayedItem({ itemId, userId: user.Id })
          : userDataApi.markUnplayedItem({ itemId, userId: user.Id }));
      } catch (error) {
        if (localItem && user.Id)
          markOfflineProgress(user.Id, itemId, lastPlayed);
        console.error(
          `Failed to mark item as ${played ? "played" : "unplayed"} on server`,
          error,
        );
        throw error;
      }
    }
  };

  const markItemPlayed = (itemId: string) => setItemPlayed(itemId, true);
  const markItemUnplayed = (itemId: string) => setItemPlayed(itemId, false);

  return {
    reportPlaybackProgress,
    saveLocalPlaybackProgress,
    reportRemotePlaybackProgress,
    markItemPlayed,
    markItemUnplayed,
    previousItem,
    nextItem,
  };
};
