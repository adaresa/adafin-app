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
import { markExpectedError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import {
  isQueuedSave,
  markOfflineProgress,
} from "@/utils/offlineProgressQueue";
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

/** The downloads whose refused save is in the log: progress is saved every few seconds. */
const loggedSaveFailures = new Set<string>();

/**
 * Runs a write that storage refuses, by throwing, on a full disk. Playback reports from effects,
 * where the error would replace the player. Returns whether the write went through.
 */
const tryToSave = (itemId: string, write: () => void): boolean => {
  try {
    write();
    return true;
  } catch (error) {
    if (!loggedSaveFailures.has(itemId)) {
      loggedSaveFailures.add(itemId);
      writeErrorLog("Could not save the playback state of a download", error);
    }
    return false;
  }
};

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

  const saveDownload = (itemId: string, download: DownloadedItem) =>
    tryToSave(itemId, () => updateDownloadedItem(itemId, download));

  const queueForSync = (userId: string, itemId: string, lastPlayed: string) =>
    tryToSave(itemId, () => markOfflineProgress(userId, itemId, lastPlayed));

  /** The download can be saved again, or deleted, while a request is out. */
  const isStillSaved = (itemId: string, stamp: string) =>
    isQueuedSave(
      getDownloadedItemById(itemId)?.item.UserData?.LastPlayedDate,
      stamp,
    );

  const refetchDownload = (itemId: string) => {
    queryClient.invalidateQueries({ queryKey: ["item", itemId] });
    queryClient.invalidateQueries({ queryKey: ["episodes"] });
  };

  /** Puts back the record a mark was written over, on the open pages too. */
  const takeBackMark = (itemId: string, before: DownloadedItem) => {
    saveDownload(itemId, before);
    refetchDownload(itemId);
  };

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

  /**
   * Synchronous, so a caller that queues its server reports saves at once. Never throws: a
   * position a full disk refuses is lost, and the next one is tried again.
   */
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

      const isSaved = saveDownload(itemId, {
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
      if (!isSaved) return;
      if (user?.Id) ownSavedStamps.set(`${user.Id}:${itemId}`, lastPlayed);
      // Queued for useOfflineProgressSync.
      if (user?.Id && (!isOnline || serverConnected !== true)) {
        queueForSync(user.Id, itemId, lastPlayed);
      }
      refetchDownload(itemId);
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
        // Queued with the stamp this user's own save wrote, while the download still carries it:
        // a mark made since has its own stamp in the queue.
        const itemId = playbackProgressInfo.ItemId;
        const stamp =
          user?.Id && itemId
            ? ownSavedStamps.get(`${user.Id}:${itemId}`)
            : undefined;
        if (user?.Id && itemId && stamp && isStillSaved(itemId, stamp)) {
          queueForSync(user.Id, itemId, stamp);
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
    let isSaved = false;
    /** Unset until the queue is asked. */
    let isQueued: boolean | undefined;

    if (localItem) {
      isSaved = saveDownload(itemId, {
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
      if (isSaved && user?.Id && (!isOnline || serverConnected !== true)) {
        isQueued = queueForSync(user.Id, itemId, lastPlayed);
      }
      refetchDownload(itemId);
    }

    if (isOnline && api && user) {
      try {
        const userDataApi = getUserDataApi(api);
        await (played
          ? userDataApi.markPlayedItem({ itemId, userId: user.Id })
          : userDataApi.markUnplayedItem({ itemId, userId: user.Id }));
      } catch (error) {
        // Queued for the offline sync, or taken back when nothing would ever send it. A newer
        // save is left alone.
        if (
          localItem &&
          isSaved &&
          user.Id &&
          !isQueued &&
          isStillSaved(itemId, lastPlayed)
        ) {
          isQueued = queueForSync(user.Id, itemId, lastPlayed);
          if (!isQueued) takeBackMark(itemId, localItem);
        }
        console.error(
          `Failed to mark item as ${played ? "played" : "unplayed"} on server`,
          error,
        );
        throw error;
      }
    } else if (localItem && (!isSaved || isQueued === false)) {
      // Not on the device, or on it alone with no sync to ever send it: the caller undoes it.
      if (isSaved) takeBackMark(itemId, localItem);
      throw markExpectedError(
        new Error("Could not save the mark on the download"),
      );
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
