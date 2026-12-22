import { PLAYBACK_PROGRESS_QUERY_KEYS } from "@/constants/Playback";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { useDownload } from "@/providers/DownloadProvider";
import { useTwoWaySync } from "./useTwoWaySync";

export function useInvalidatePlaybackProgressCache() {
  const queryClient = useNetworkAwareQueryClient();
  const { getDownloadedItems, triggerRefresh } = useDownload();
  const { pullPlaybackStates } = useTwoWaySync();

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
    if (downloadedFiles?.length) {
      // Takes the server's newer state and sends none: only the offline sync
      // knows whose local progress it is.
      const results = await pullPlaybackStates(
        downloadedFiles.map((downloadedItem) => downloadedItem.item.Id!),
      );
      // A pull rewrote records the pages above were already refetched from.
      const pulled = results.includes("pulled");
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
