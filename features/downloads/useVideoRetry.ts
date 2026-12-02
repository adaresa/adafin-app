import { useCallback } from "react";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { store } from "@/utils/store";
import { type FailedVideoEntry, retryFailedVideo } from "./failedVideos";
import { startVideoDownload } from "./videoStart";

/**
 * Retries a failed video download with what the user chose the first time
 * (version, quality, tracks), from a fresh stream (`videoStart.ts`).
 */
export const useVideoRetry = () => {
  const { startBackgroundDownload } = useDownload();
  const { settings } = useSettings();
  return useCallback(
    (entry: FailedVideoEntry) =>
      retryFailedVideo(entry, async (failed) => {
        const api = store.get(apiAtom);
        const userId = store.get(userAtom)?.Id;
        if (!api || !userId) return "no_url";
        return startVideoDownload({
          api,
          userId,
          settings,
          itemId: failed.itemId,
          choices: {
            mediaSourceId: failed.mediaSource?.Id,
            bitrate: failed.maxBitrate,
            audioIndex: failed.audioStreamIndex,
            subtitleIndex: failed.subtitleStreamIndex,
          },
          start: startBackgroundDownload,
        });
      }),
    [startBackgroundDownload, settings],
  );
};
