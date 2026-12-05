import { PLAYBACK_PROGRESS_QUERY_KEYS } from "@/constants/Playback";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { useDownload } from "@/providers/DownloadProvider";
import { useTwoWaySync } from "./useTwoWaySync";

export function useInvalidatePlaybackProgressCache() {
  const queryClient = useNetworkAwareQueryClient();
  const { getDownloadedItems, triggerRefresh } = useDownload();
  const { syncPlaybackStateDetailed } = useTwoWaySync();

  const revalidate = async () => {
    const queriesToInvalidate = PLAYBACK_PROGRESS_QUERY_KEYS.map((key) => [
      ...key,
    ]);

    await Promise.all(
      queriesToInvalidate.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );

    const downloadedFiles = getDownloadedItems();
    if (downloadedFiles) {
      // Takes the server's newer state and sends none: only the offline sync
      // knows whose local progress it is. allSettled: callers fire and forget.
      const syncResults = await Promise.allSettled(
        downloadedFiles.map((downloadedItem) =>
          syncPlaybackStateDetailed(downloadedItem.item.Id!),
        ),
      );
      // syncPlaybackStateDetailed resolves on its errors: a rejection is a bug.
      for (const result of syncResults) {
        if (result.status === "rejected") {
          console.error(
            "Unexpected syncPlaybackState rejection:",
            result.reason,
          );
        }
      }
      // A pull rewrote records the pages above were already refetched from.
      const pulled = syncResults.some(
        (result) => result.status === "fulfilled" && result.value === "pulled",
      );
      if (pulled) {
        triggerRefresh();
        await Promise.all(
          queriesToInvalidate.map((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
          ),
        );
      }
    }
  };

  return revalidate;
}
