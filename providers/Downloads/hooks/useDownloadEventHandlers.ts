import { File } from "expo-file-system";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import {
  DOWNLOAD_FAILURE_TOAST_DURATION_MS,
  FAILED_DOWNLOAD_CARD_REMOVAL_DELAY_MS,
} from "@/constants/Downloads";
import type {
  DownloadCompleteEvent,
  DownloadErrorEvent,
  DownloadProgressEvent,
  DownloadStartedEvent,
} from "@/modules";
import { BackgroundDownloader } from "@/modules";
import { getHeadersForUrl } from "@/utils/customHeaders";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { cancelTransfer, isCancelledTransfer } from "../cancelledTransfers";
import {
  classifyDownloadError,
  downloadFailureReason,
} from "../downloadErrors";
import {
  deletePendingDownloadFiles,
  deleteUnclaimedVideo,
} from "../fileOperations";
import { finishDownload } from "../finishDownload";
import {
  getNotificationContent,
  sendDownloadNotification,
} from "../notifications";
import {
  getPendingDownload,
  isTransferOf,
  removePendingDownload,
  updatePendingDownload,
} from "../pendingDownloads";
import type { JobStatus } from "../types";
import { filePathToUri, getDownloadToastId } from "../utils";
import { reEnqueue } from "./useDownloadReconciliation";
import {
  addSpeedDataPoint,
  calculateSpeed,
  clearSpeedData,
} from "./useDownloadSpeedCalculator";

interface UseDownloadEventHandlersProps {
  processes: JobStatus[];
  updateProcess: (
    processId: string,
    updater: Partial<JobStatus> | ((current: JobStatus) => Partial<JobStatus>),
  ) => void;
  removeProcess: (id: string) => void;
  onSuccess?: () => void;
  onDataChange?: () => void;
}

/**
 * Download event listeners. Events are matched by the `itemId` native echoes back from the
 * enqueue metadata; events without one are not ours (AudioStorage's) and are ignored. Completion
 * is finalized from the persisted pending record, so it works across app sessions.
 */
/**
 * System interruptions per item in this runtime. Past the cap the download fails
 * normally: a cause that cancels every new task would otherwise loop for ever.
 */
const MAX_INTERRUPTIONS = 3;
const interruptions = new Map<string, number>();

export function useDownloadEventHandlers({
  processes,
  updateProcess,
  removeProcess,
  onSuccess,
  onDataChange,
}: UseDownloadEventHandlersProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const startedSub = BackgroundDownloader.addStartedListener(
      (event: DownloadStartedEvent) => {
        const itemId = event.itemId;
        if (!itemId) return;

        if (!getPendingDownload(itemId)) {
          // The record is saved before native gets the download, so a start without one was
          // cancelled while native was starting it, when the cancel could only try the queue.
          cancelTransfer(event.taskId);
          return;
        }

        updatePendingDownload(itemId, {
          status: "downloading",
          taskId: event.taskId,
        });
        updateProcess(itemId, { status: "downloading", startTime: new Date() });
      },
    );

    return () => startedSub.remove();
  }, [updateProcess]);

  const lastLoggedProgress = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const progressSub = BackgroundDownloader.addProgressListener(
      (event: DownloadProgressEvent) => {
        const processId = event.itemId;
        if (!processId) {
          return;
        }

        if (
          typeof event.bytesWritten !== "number" ||
          event.bytesWritten < 0 ||
          !Number.isFinite(event.bytesWritten)
        ) {
          return;
        }

        if (
          typeof event.progress !== "number" ||
          event.progress < 0 ||
          event.progress > 1 ||
          !Number.isFinite(event.progress)
        ) {
          return;
        }

        addSpeedDataPoint(processId, event.bytesWritten);
        const speed = calculateSpeed(processId);

        // A transcode has no total size.
        const isTranscoding = !(
          event.totalBytes > 0 && Number.isFinite(event.totalBytes)
        );

        let estimatedTotalBytes: number | undefined;
        if (!isTranscoding) {
          estimatedTotalBytes = event.totalBytes;
        } else {
          // A transcode's size is estimated from its bitrate.
          const process = processes.find((p) => p.id === processId);
          if (process) {
            const { estimateTranscodeSize } = require("@/utils/downloadSize");
            estimatedTotalBytes = estimateTranscodeSize(
              process.maxBitrate.value,
              process.mediaSource?.Bitrate,
              process.item.RunTimeTicks,
            );
          }
        }

        let progress: number;
        if (event.progress > 0) {
          progress = Math.min(Math.floor(event.progress * 100), 99);
        } else if (estimatedTotalBytes && event.bytesWritten > 0) {
          progress = Math.min(
            Math.floor((event.bytesWritten / estimatedTotalBytes) * 100),
            99,
          );
        } else {
          progress = 0;
        }

        const lastProgress = lastLoggedProgress.current.get(processId) ?? -1;
        const progressMilestone = Math.floor(progress / 10) * 10;
        const lastMilestone = Math.floor(lastProgress / 10) * 10;

        // Log on crossing a 10% milestone, or on first reaching 99%.
        const shouldLog =
          progressMilestone !== lastMilestone ||
          (progress === 99 && lastProgress < 99);

        if (shouldLog) {
          console.log(
            `[DPL] ${processId.slice(0, 8)}... ${progress}% (${(event.bytesWritten / 1024 / 1024).toFixed(0)}/${estimatedTotalBytes ? (estimatedTotalBytes / 1024 / 1024).toFixed(0) : "?"}MB @ ${speed ? (speed / 1024 / 1024).toFixed(1) : "?"}MB/s)`,
          );
          lastLoggedProgress.current.set(processId, progress);
        }

        // Native already throttles these events to one every 500ms.
        updateProcess(processId, {
          progress,
          bytesDownloaded: event.bytesWritten,
          lastProgressUpdateTime: new Date(),
          speed,
          estimatedTotalSizeBytes: estimatedTotalBytes,
          isTranscoding,
        });
      },
    );

    return () => progressSub.remove();
  }, [updateProcess, processes]);

  useEffect(() => {
    const completeSub = BackgroundDownloader.addCompleteListener(
      async (event: DownloadCompleteEvent) => {
        const itemId = event.itemId;
        if (!itemId) return;

        const record = getPendingDownload(itemId);
        // A record waiting on another task or file belongs to a restart of the item. One still
        // queued has no task id: only the cancel and the file tell then.
        const isStale =
          !!record &&
          (isCancelledTransfer(event.taskId) ||
            (record.taskId !== undefined && record.taskId !== event.taskId) ||
            !isTransferOf(record, event.filePath));
        if (!record || isStale) {
          // Finalized before this event (by reconciliation), or cancelled while it finished.
          // deleteUnclaimedVideo keeps a file a download still accounts for.
          deleteUnclaimedVideo(event.filePath);
          return;
        }

        try {
          const videoFile = new File(filePathToUri(event.filePath));
          const videoFileSize = videoFile.info().size || 0;

          console.log(
            `[COMPLETE] Video download complete (${videoFileSize} bytes) for ${record.item.Name}`,
          );

          // The live isTranscoding from progress events; finishDownload falls back to the
          // media source after a relaunch.
          const process = processes.find((p) => p.id === itemId);
          finishDownload(record, videoFileSize, process?.isTranscoding);

          updateProcess(itemId, {
            status: "completed",
            progress: 100,
          });

          const notificationContent = getNotificationContent(record.item, t);
          await sendDownloadNotification(
            notificationContent.title,
            notificationContent.body,
          );

          onSuccess?.();
          onDataChange?.();

          clearSpeedData(itemId);

          setTimeout(() => {
            removeProcess(itemId);
          }, 2000);
        } catch (error) {
          // A finished download is discarded here, so always report it. `record` is the one
          // read on entry: finishDownload may have cleared the store.
          writeErrorLog("Handling download completion failed", error);
          removePendingDownload(itemId);
          updateProcess(itemId, { status: "error" });
          clearSpeedData(itemId);
          removeProcess(itemId);
        }
      },
    );

    return () => completeSub.remove();
  }, [processes, updateProcess, removeProcess, onSuccess, onDataChange, t]);

  useEffect(() => {
    const errorSub = BackgroundDownloader.addErrorListener(
      async (event: DownloadErrorEvent) => {
        const itemId = event.itemId;
        if (!itemId) return;

        const record = getPendingDownload(itemId);
        if (!record) return;

        // Only while the record still names that task: a reconcile may have
        // queued it again already.
        if (event.interrupted && record.taskId !== event.taskId) return;
        const interrupted = (interruptions.get(itemId) ?? 0) + 1;
        if (event.interrupted) interruptions.set(itemId, interrupted);
        if (event.interrupted && interrupted <= MAX_INTERRUPTIONS) {
          writeToLog(
            "INFO",
            `Download interrupted by the system (${event.reason ?? "unknown"}); queued again`,
          );
          clearSpeedData(itemId);
          updateProcess(itemId, {
            status: "queued",
            progress: 0,
            bytesDownloaded: 0,
          });
          if (
            !(await reEnqueue(record, getHeadersForUrl(record.inputUrl, {}))) &&
            // Not when the item was started again meanwhile: that card is the new download's.
            !getPendingDownload(itemId)
          ) {
            updateProcess(itemId, { status: "error" });
          }
          return;
        }

        // User-environment failures stay in the local log; the rest is reported once per
        // distinct error per session.
        const errorClass = classifyDownloadError(String(event.error));
        if (errorClass.kind === "environment") {
          writeToLog("WARN", "Download failed (user environment)", event.error);
        } else {
          writeErrorLog("Download failed", errorClass.detail);
        }

        removePendingDownload(itemId);
        deletePendingDownloadFiles(record);
        const failure = downloadFailureReason(
          String(event.error),
          !!record.mediaSource.TranscodingUrl,
        );
        updateProcess(itemId, { status: "error", failure: failure.kind });

        clearSpeedData(itemId);

        const notificationContent = getNotificationContent(
          record.item,
          t,
          failure,
        );
        const notified = await sendDownloadNotification(
          notificationContent.title,
          notificationContent.body,
        );
        // Replaces the "started" toast: the notification takes over, or without notification
        // permission the reason shows here.
        const toastId = getDownloadToastId(itemId);
        if (notified) {
          toast.dismiss(toastId);
        } else {
          toast.error(notificationContent.title, {
            id: toastId,
            description: notificationContent.body,
            duration: DOWNLOAD_FAILURE_TOAST_DURATION_MS,
          });
        }

        setTimeout(() => {
          removeProcess(itemId);
        }, FAILED_DOWNLOAD_CARD_REMOVAL_DELAY_MS);
      },
    );

    return () => errorSub.remove();
  }, [updateProcess, removeProcess, t]);
}
