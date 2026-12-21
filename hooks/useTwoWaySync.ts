import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi, getUserDataApi } from "@jellyfin/sdk/lib/utils/api";
import { AxiosError } from "axios";
import { useAtomValue } from "jotai";
import chunk from "lodash/chunk";
import { DOWNLOAD_STATE_PULL_CHUNK } from "@/constants/Downloads";
import { useDownload } from "@/providers/DownloadProvider";
import { writeErrorLog } from "@/utils/log";
import { isQueuedSave } from "@/utils/offlineProgressQueue";
import { apiAtom, userAtom } from "../providers/JellyfinProvider";
import { useNetworkStatus } from "./useNetworkStatus";

/**
 * "skipped": nothing applied (already agreed, or not this user's to send);
 * "failed": offline or the request failed.
 */
export type PlaybackSyncResult =
  | "pushed"
  | "pulled"
  | "unchanged"
  | "missing"
  | "failed";

export const useTwoWaySync = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { getDownloadedItemById, updateDownloadedItem } = useDownload();
  const { isConnected } = useNetworkStatus();

  /**
   * The more recent of the local and server state wins. [stamp] is the
   * LastPlayedDate this user's queued save wrote: local progress is shared by
   * every account on the device, so without it only the server's is taken.
   */
  const syncPlaybackStateDetailed = async (
    itemId: string,
    { stamp }: { stamp?: string } = {},
  ): Promise<PlaybackSyncResult> => {
    if (!api || !user || !isConnected) {
      return "failed";
    }

    if (!getDownloadedItemById(itemId)) return "unchanged";

    const fetchRemoteItem = async (): Promise<
      BaseItemDto | "missing" | undefined
    > => {
      try {
        return (await getLibraryApi(api).getItem({ itemId, userId: user.Id }))
          .data;
      } catch (error) {
        // Deleted on the server while still downloaded.
        if (error instanceof AxiosError && error.response?.status === 404) {
          return "missing";
        }
        writeErrorLog(
          "Fetching remote item during playback sync failed",
          error,
        );
        return undefined;
      }
    };
    const fetched = await fetchRemoteItem();
    if (fetched === "missing") return "missing";
    if (!fetched) return "failed";
    return reconcile(itemId, fetched, stamp);
  };

  const reconcile = async (
    itemId: string,
    remoteItem: BaseItemDto,
    stamp?: string,
  ): Promise<PlaybackSyncResult> => {
    if (!api || !user) return "failed";
    // A save can land while the fetch is out: use the record as it is now.
    const currentItem = getDownloadedItemById(itemId);
    if (!currentItem) return "unchanged";
    const localItem = currentItem;
    // Saved again meanwhile (another account, or this one playing on): no
    // longer the save this user queued. Its own save queued or reported itself.
    if (
      stamp !== undefined &&
      !isQueuedSave(localItem.item.UserData?.LastPlayedDate, stamp)
    ) {
      return "unchanged";
    }

    const localLastPlayed = localItem.item.UserData?.LastPlayedDate
      ? new Date(localItem.item.UserData.LastPlayedDate)
      : new Date(0);
    const remoteLastPlayed = remoteItem.UserData?.LastPlayedDate
      ? new Date(remoteItem.UserData.LastPlayedDate)
      : new Date(0);

    if (remoteLastPlayed > localLastPlayed) {
      updateDownloadedItem(itemId, {
        ...localItem,
        item: {
          ...localItem.item,
          UserData: {
            Key: "",
            ...localItem.item.UserData,
            ...(remoteItem.UserData?.Key !== undefined && {
              Key: remoteItem.UserData.Key,
            }),
            LastPlayedDate: remoteItem.UserData?.LastPlayedDate,
            PlaybackPositionTicks: remoteItem.UserData?.PlaybackPositionTicks,
            Played: remoteItem.UserData?.Played,
            PlayedPercentage: remoteItem.UserData?.PlayedPercentage,
          },
        },
      });
      return "pulled";
    } else if (remoteLastPlayed < localLastPlayed) {
      if (stamp === undefined) return "unchanged";
      try {
        await getUserDataApi(api).updateItemUserData({
          itemId: localItem.item.Id!,
          userId: user.Id,
          updateUserItemDataDto: {
            Played: localItem.item.UserData?.Played,
            PlaybackPositionTicks:
              localItem.item.UserData?.PlaybackPositionTicks,
            PlayedPercentage: localItem.item.UserData?.PlayedPercentage,
            LastPlayedDate: localItem.item.UserData?.LastPlayedDate,
          },
        });
      } catch (error) {
        // Offline progress would otherwise never reach the server, silently.
        writeErrorLog("Pushing offline playback state to server failed", error);
        return "failed";
      }
      return "pushed";
    }
    return "unchanged";
  };

  /**
   * Takes the server's newer state for these downloads and sends none. One
   * request for many: one each, a launch with fifty downloads sent fifty.
   */
  const pullPlaybackStates = async (
    itemIds: readonly string[],
  ): Promise<PlaybackSyncResult[]> => {
    if (!api || !user || !isConnected) return itemIds.map(() => "failed");

    const results = await Promise.all(
      chunk(itemIds, DOWNLOAD_STATE_PULL_CHUNK).map(
        async (ids): Promise<PlaybackSyncResult[]> => {
          try {
            const { data } = await getLibraryApi(api).getItems({
              ids,
              userId: user.Id,
              enableUserData: true,
              enableImages: false,
              enableTotalRecordCount: false,
            });
            const remote = new Map(
              (data.Items ?? []).map((item) => [item.Id, item]),
            );
            return await Promise.all(
              ids.map((id) => {
                const item = remote.get(id);
                return item ? reconcile(id, item) : ("missing" as const);
              }),
            );
          } catch (error) {
            writeErrorLog("Fetching downloads' playback state failed", error);
            return ids.map(() => "failed" as const);
          }
        },
      ),
    );
    return results.flat();
  };

  return { syncPlaybackStateDetailed, pullPlaybackStates };
};
