import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { File, Paths } from "expo-file-system";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import type { Bitrate } from "@/components/BitrateSelector";
import useImageStorage from "@/hooks/useImageStorage";
import { BackgroundDownloader } from "@/modules";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getOrSetDeviceId } from "@/utils/device";
import useDownloadHelper from "@/utils/download";
import { estimateDownloadActivitySize } from "@/utils/downloadSize";
import { writeErrorLog } from "@/utils/log";
import { redactCredentials } from "@/utils/redactCredentials";
import { downloadAdditionalAssets } from "../additionalDownloads";
import { cancelTransfer } from "../cancelledTransfers";
import {
  clearAllDownloadedItems,
  getAllDownloadedItems,
  removeDownloadedItem,
} from "../database";
import {
  calculateTotalDownloadedSize,
  deleteAllAssociatedFiles,
  deletePendingDownloadFiles,
} from "../fileOperations";
import { buildDownloadActivityMetadata } from "../liveActivity";
import {
  getPendingDownload,
  pendingDownloadFileUri,
  removePendingDownload,
  savePendingDownload,
  updatePendingDownload,
} from "../pendingDownloads";
import type { JobStatus } from "../types";
import { getDownloadToastId, mediaFileName, uriToFilePath } from "../utils";
import { clearSpeedData } from "./useDownloadSpeedCalculator";

/**
 * Starts not yet handed to native, by item id. A start is here from its first step, which keeps
 * a second start of the item out while the first writes its assets, before any card or record.
 * A cancel in that stretch (the card is up before the record, and the record has no task id
 * until native answers) cleans up, drops the entry and marks the start to stop at its next step.
 */
type StartInFlight = {
  cancelled: boolean;
  mediaSource: MediaSourceInfo;
  videoFileName: string;
};
const startsInFlight = new Map<string, StartInFlight>();

interface UseDownloadOperationsProps {
  processes: JobStatus[];
  setProcesses: (updater: (prev: JobStatus[]) => JobStatus[]) => void;
  removeProcess: (id: string) => void;
  api: any;
  authHeader?: string;
  onDataChange?: () => void;
}

export function useDownloadOperations({
  processes,
  setProcesses,
  removeProcess,
  api,
  authHeader,
  onDataChange,
}: UseDownloadOperationsProps) {
  const { t } = useTranslation();
  const { saveSeriesPrimaryImage } = useDownloadHelper();
  const { saveImage } = useImageStorage();

  const startBackgroundDownload = useCallback(
    async (
      url: string,
      item: BaseItemDto,
      mediaSource: MediaSourceInfo,
      maxBitrate: Bitrate,
      audioStreamIndex?: number,
      subtitleStreamIndex?: number,
    ) => {
      if (!api || !item.Id || !authHeader) {
        console.warn("startBackgroundDownload ~ Missing required params");
        throw new Error("startBackgroundDownload ~ Missing required params");
      }

      const processId = item.Id;
      const videoFileName = mediaFileName(
        item.Id,
        mediaSource.Id ?? item.Id,
        "mp4",
      );
      const start: StartInFlight = {
        cancelled: false,
        mediaSource,
        videoFileName,
      };

      try {
        const deviceId = getOrSetDeviceId();

        // Already downloading: a process, a pending record, or a start that has neither yet.
        const existingProcess = processes.find((p) => p.id === processId);
        if (
          existingProcess ||
          getPendingDownload(processId) ||
          startsInFlight.has(processId)
        ) {
          toast.info(
            t("home.downloads.toasts.item_already_downloading", {
              item: item.Name,
            }),
          );
          return;
        }
        startsInFlight.set(processId, start);

        const additionalAssets = await downloadAdditionalAssets({
          item,
          mediaSource,
          videoFileName,
          api,
          saveImageFn: saveImage,
          saveSeriesImageFn: saveSeriesPrimaryImage,
        });

        let downloadUrl = url;
        if (url.startsWith("/")) {
          const basePath = api.basePath || "";
          downloadUrl = `${basePath}${url}`;
          console.log(
            `[DOWNLOAD] Converted relative URL to absolute: ${redactCredentials(downloadUrl)}`,
          );
        }

        const jobStatus: JobStatus = {
          id: processId,
          inputUrl: downloadUrl,
          item,
          itemId: item.Id,
          deviceId,
          progress: 0,
          status: "queued",
          timestamp: new Date(),
          mediaSource: additionalAssets.updatedMediaSource,
          maxBitrate,
          bytesDownloaded: 0,
          trickPlayData: additionalAssets.trickPlayData,
          introSegments: additionalAssets.introSegments,
          creditSegments: additionalAssets.creditSegments,
          recapSegments: additionalAssets.recapSegments,
          commercialSegments: additionalAssets.commercialSegments,
          previewSegments: additionalAssets.previewSegments,
          audioStreamIndex,
          subtitleStreamIndex,
        };

        // Cancelled before its card was up, so before the assets above were written. They go
        // now, unless the same version has been started again and owns them.
        if (start.cancelled) {
          const newer =
            startsInFlight.get(processId) ?? getPendingDownload(processId);
          if (newer?.videoFileName !== videoFileName) {
            deletePendingDownloadFiles({
              itemId: processId,
              mediaSource,
              videoFileName,
            });
          }
          return;
        }

        // From here on the card, and its cancel button, is on screen.
        setProcesses((prev) => [...prev, jobStatus]);

        const videoFile = new File(Paths.document, videoFileName);
        const destinationPath = uriToFilePath(videoFile.uri);

        console.log(`[DOWNLOAD] Starting video: ${item.Name}`);
        console.log(
          `[DOWNLOAD] Download URL: ${redactCredentials(downloadUrl)}`,
        );

        // Drives the iOS Live Activity, and its itemId comes back in every download event on
        // both platforms. Poster staging can fail; itemId must not, so a minimal payload is
        // always produced.
        let activityMetadata: Awaited<
          ReturnType<typeof buildDownloadActivityMetadata>
        >;
        try {
          activityMetadata = await buildDownloadActivityMetadata({
            item,
            api,
            t,
            // A waiting download counts in the Live Activity's total by this.
            estimatedTotalBytes:
              estimateDownloadActivitySize(
                mediaSource,
                maxBitrate.value,
                item.RunTimeTicks,
              ) ??
              mediaSource.Size ??
              undefined,
          });
        } catch (error) {
          console.warn("[DOWNLOAD] Live Activity metadata failed:", error);
        }
        activityMetadata ??= {
          itemId: item.Id,
          title: item.Name ?? "",
          subtitle: "",
          labels: {},
        };
        // iOS runs only a couple of server transcodes at once.
        activityMetadata = {
          ...activityMetadata,
          transcoded: Boolean(mediaSource.TranscodingUrl),
        };

        // cancelDownload has cleaned up and told the user. Nothing more here: the item may have
        // been started again, and the files would be the new start's.
        if (start.cancelled) return;

        // Saved before native gets it, so a later session can account for every transfer.
        savePendingDownload({
          itemId: processId,
          status: "queued",
          enqueuedAt: new Date().toISOString(),
          inputUrl: downloadUrl,
          videoFileName,
          item,
          mediaSource: additionalAssets.updatedMediaSource,
          maxBitrate,
          deviceId,
          trickPlayData: additionalAssets.trickPlayData,
          introSegments: additionalAssets.introSegments,
          creditSegments: additionalAssets.creditSegments,
          recapSegments: additionalAssets.recapSegments,
          commercialSegments: additionalAssets.commercialSegments,
          previewSegments: additionalAssets.previewSegments,
          audioStreamIndex,
          subtitleStreamIndex,
          activityMetadata,
        });

        const taskId = await BackgroundDownloader.enqueueDownload(
          downloadUrl,
          destinationPath,
          activityMetadata,
          getJellyfinHeadersForUrl(downloadUrl, api?.basePath),
        );

        // A cancel while native was taking it found the record but no task id, so it could
        // only try the queue.
        if (start.cancelled) {
          if (taskId !== -1) {
            cancelTransfer(taskId);
          } else {
            BackgroundDownloader.cancelQueuedDownload(downloadUrl);
          }
          return;
        }

        // Native can fail before answering: the error handler then removed the record and
        // took this toast id.
        if (!getPendingDownload(processId)) return;

        if (taskId !== -1) {
          updatePendingDownload(processId, {
            status: "downloading",
            taskId,
          });
          setProcesses((prev) =>
            prev.map((p) =>
              p.id === processId && p.status === "queued"
                ? {
                    ...p,
                    status: "downloading",
                    startTime: p.startTime ?? new Date(),
                  }
                : p,
            ),
          );
        }

        toast.success(
          t("home.downloads.toasts.download_started_for_item", {
            item: item.Name,
          }),
          { id: getDownloadToastId(processId) },
        );
      } catch (error) {
        // Cancelled and told; the record and files may belong to a newer start by now.
        if (start.cancelled) {
          console.warn("[DOWNLOAD] Cancelled start failed afterwards:", error);
          return;
        }

        writeErrorLog("Failed to start download", error);
        if (item.Id) {
          const record = getPendingDownload(item.Id);
          removePendingDownload(item.Id);
          removeProcess(item.Id);
          // A start that fails before saving the record has still written its assets.
          deletePendingDownloadFiles(
            record ?? { itemId: item.Id, mediaSource, videoFileName },
          );
        }
        toast.error(t("home.downloads.toasts.failed_to_start_download"), {
          description: error instanceof Error ? error.message : "Unknown error",
        });
        throw error;
      } finally {
        if (startsInFlight.get(processId) === start) {
          startsInFlight.delete(processId);
        }
      }
    },
    [api, authHeader, processes, setProcesses, removeProcess, t],
  );

  const cancelDownload = useCallback(
    async (id: string) => {
      const start = startsInFlight.get(id);
      if (start) {
        start.cancelled = true;
        // Removed now: the item can be started again before the cancelled start notices.
        startsInFlight.delete(id);
      }

      const record = getPendingDownload(id);

      if (record?.status === "downloading" && record.taskId !== undefined) {
        cancelTransfer(record.taskId);
      } else if (record) {
        // Still queued natively.
        BackgroundDownloader.cancelQueuedDownload(record.inputUrl);
      }

      removePendingDownload(id);
      removeProcess(id);
      clearSpeedData(id);

      // Cleaned up here, not when a cancelled start resumes: by then the names may belong to
      // a new start of the item.
      if (record) {
        deletePendingDownloadFiles(record);
      } else if (start) {
        deletePendingDownloadFiles({
          itemId: id,
          mediaSource: start.mediaSource,
          videoFileName: start.videoFileName,
        });
      }
      toast.info(t("home.downloads.toasts.download_cancelled"));
    },
    [removeProcess, t],
  );

  const deleteFile = useCallback(
    async (id: string) => {
      const itemToDelete = removeDownloadedItem(id);

      if (itemToDelete) {
        try {
          deleteAllAssociatedFiles(itemToDelete);
          toast.success(
            t("home.downloads.toasts.file_deleted", {
              item: itemToDelete.item.Name,
            }),
          );
          onDataChange?.();
        } catch (error) {
          console.error("Failed to delete files:", error);
        }
      }
    },
    [t, onDataChange],
  );

  const deleteItems = useCallback(
    async (ids: string[]) => {
      for (const id of ids) {
        await deleteFile(id);
      }
    },
    [deleteFile],
  );

  const deleteAllFiles = useCallback(async () => {
    const allItems = getAllDownloadedItems();

    // Database first: downloads sharing a file name would otherwise keep each other's files.
    clearAllDownloadedItems();

    for (const item of allItems) {
      try {
        deleteAllAssociatedFiles(item);
      } catch (error) {
        console.error("Failed to delete file:", error);
      }
    }

    toast.success(t("home.downloads.toasts.all_files_deleted"));
    onDataChange?.();
  }, [t, onDataChange]);

  const deleteFileByType = useCallback(
    async (itemType: string) => {
      const allItems = getAllDownloadedItems();
      const itemsToDelete = allItems.filter(
        (item) => item.item.Type === itemType,
      );

      if (itemsToDelete.length === 0) {
        console.log(`[DELETE] No items found with type: ${itemType}`);
        return;
      }

      console.log(
        `[DELETE] Deleting ${itemsToDelete.length} items of type: ${itemType}`,
      );

      for (const item of itemsToDelete) {
        try {
          deleteAllAssociatedFiles(item);
          removeDownloadedItem(item.item.Id || "");
        } catch (error) {
          console.error(
            `Failed to delete ${itemType} file ${item.item.Name}:`,
            error,
          );
        }
      }

      const itemLabel =
        itemType === "Movie"
          ? t("common.movies")
          : itemType === "Episode"
            ? t("common.episodes")
            : itemType;

      toast.success(
        t("home.downloads.toasts.files_deleted_by_type", {
          count: itemsToDelete.length,
          type: itemLabel,
          defaultValue: `${itemsToDelete.length} ${itemLabel} deleted`,
        }),
      );

      onDataChange?.();
    },
    [t, onDataChange],
  );

  const appSizeUsage = useCallback(async () => {
    let totalSize = calculateTotalDownloadedSize();

    // In-progress downloads write straight to their final path, so they count as app usage.
    for (const process of processes) {
      try {
        const record = getPendingDownload(process.id);
        if (!record) continue;
        const file = new File(pendingDownloadFileUri(record));
        if (file.exists) {
          totalSize += file.size ?? 0;
        }
      } catch {
        // Not created yet.
      }
    }

    try {
      return {
        total: Paths.totalDiskSpace,
        remaining: Paths.availableDiskSpace,
        appSize: totalSize,
      };
    } catch (error) {
      console.error("Failed to get disk storage info:", error);
      return {
        total: 0,
        remaining: 0,
        appSize: totalSize,
      };
    }
  }, [processes]);

  return {
    startBackgroundDownload,
    cancelDownload,
    deleteFile,
    deleteItems,
    deleteAllFiles,
    deleteFileByType,
    appSizeUsage,
  };
}
