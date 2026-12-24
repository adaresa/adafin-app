import { File, Paths } from "expo-file-system";
import type { TFunction } from "i18next";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import type { ActiveDownload } from "@/modules";
import { BackgroundDownloader } from "@/modules";
import { getHeadersForUrl } from "@/utils/customHeaders";
import { isDownloadIncomplete } from "@/utils/downloadedMedia";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { cutShortReason, notRecordedReason } from "../downloadErrors";
import { notifyDownloadFailure } from "../failureNotice";
import { deletePendingDownloadFiles } from "../fileOperations";
import { finishDownload } from "../finishDownload";
import {
  getPendingDownload,
  getPendingDownloads,
  isTransferOf,
  type PendingDownload,
  pendingDownloadFileUri,
  removePendingDownload,
  updatePendingDownload,
} from "../pendingDownloads";
import type { JobStatus } from "../types";
import { isPlainFileName, uriToFilePath } from "../utils";

interface UseDownloadReconciliationProps {
  setProcesses: (updater: (prev: JobStatus[]) => JobStatus[]) => void;
  onDataChange?: () => void;
}

// Once per JS runtime, not per provider mount — remounts must not re-enqueue anything.
let hasReconciled = false;

function jobFromRecord(
  record: PendingDownload,
  status: "queued" | "downloading",
): JobStatus {
  return {
    id: record.itemId,
    inputUrl: record.inputUrl,
    item: record.item,
    itemId: record.itemId,
    deviceId: record.deviceId,
    progress: 0,
    status,
    timestamp: new Date(),
    mediaSource: record.mediaSource,
    maxBitrate: record.maxBitrate,
    bytesDownloaded: 0,
    trickPlayData: record.trickPlayData,
    introSegments: record.introSegments,
    creditSegments: record.creditSegments,
    recapSegments: record.recapSegments,
    commercialSegments: record.commercialSegments,
    previewSegments: record.previewSegments,
    audioStreamIndex: record.audioStreamIndex,
    subtitleStreamIndex: record.subtitleStreamIndex,
  };
}

/**
 * Re-enqueues a record with its headers. Returns whether it survived: a failure drops it, and one
 * replaced while native answered is left to its replacement.
 */
export async function reEnqueue(
  record: PendingDownload,
  headers?: Record<string, string>,
): Promise<boolean> {
  try {
    const destinationPath = uriToFilePath(pendingDownloadFileUri(record));
    const taskId = await BackgroundDownloader.enqueueDownload(
      record.inputUrl,
      destinationPath,
      record.activityMetadata,
      headers,
    );
    if (!isCurrent(record)) return false;
    if (taskId !== -1) {
      updatePendingDownload(record.itemId, { status: "downloading", taskId });
    } else if (record.status !== "queued") {
      // Waiting natively for a slot; its started event brings the task id.
      updatePendingDownload(record.itemId, {
        status: "queued",
        taskId: undefined,
      });
    }
    return true;
  } catch (error) {
    // A dropped record loses the download silently, so report it.
    writeErrorLog("Re-enqueueing interrupted download failed", error);
    if (!isCurrent(record)) return false;
    removePendingDownload(record.itemId);
    deletePendingDownloadFiles(record);
    return false;
  }
}

/**
 * Whether `record` is still the one stored for its item. While the run waits on native, a download
 * can finish or fail, and the item can be started again: the stored record then has another start
 * time, even for the same version.
 */
function isCurrent(record: PendingDownload): boolean {
  return getPendingDownload(record.itemId)?.enqueuedAt === record.enqueuedAt;
}

/**
 * Settles pending records left by a previous JS runtime: native keeps transferring after the app
 * dies but cannot write the downloads database. Per record: a running or natively queued task
 * gets its UI process back (iOS persists its queue, but not the proxy headers, so a task needing
 * them is re-queued with them); an existing video file is finalized, or dropped with a notice when it is cut short; one native lost
 * (the process died, or a force quit cancelled it) is queued again.
 */
export function useDownloadReconciliation({
  setProcesses,
  onDataChange,
}: UseDownloadReconciliationProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (Platform.isTV || hasReconciled) return;
    hasReconciled = true;
    void reconcilePendingDownloads({ setProcesses, onDataChange, t });
  }, [setProcesses, onDataChange, t]);
}

/**
 * iOS delivers the events of tasks that ended while the app was gone just after launch: a
 * completion moves the file, a cancellation frees the record. Waited for a few times, so neither
 * is mistaken for a lost download (queued twice) before it lands. One that never settles (an
 * entry whose event was lost) is then treated as gone.
 */
const SETTLE_CHECKS = 5;
const SETTLE_WAIT_MS = 2_000;

const queryNative = async (): Promise<ActiveDownload[] | undefined> => {
  try {
    return await BackgroundDownloader.getActiveDownloads();
  } catch (error) {
    writeErrorLog("Querying native downloads failed", error);
    return undefined;
  }
};

/** The hook's work, once per runtime; exported for its tests. */
export async function reconcilePendingDownloads({
  setProcesses,
  onDataChange,
  t,
  settleWaitMs = SETTLE_WAIT_MS,
}: UseDownloadReconciliationProps & {
  t: TFunction;
  settleWaitMs?: number;
}): Promise<void> {
  if (getPendingDownloads().length === 0) return;

  let queried = await queryNative();
  const recorded = new Set(
    getPendingDownloads().map((record) => record.itemId),
  );
  // A settling entry no record claims (its record already finalized or dropped)
  // would wait for ever: native forgets it now.
  for (const download of queried ?? []) {
    if (
      download.state === "settling" &&
      !(download.itemId && recorded.has(download.itemId))
    ) {
      BackgroundDownloader.cancelDownload(download.taskId);
    }
  }
  const awaited = (downloads: ActiveDownload[] | undefined) =>
    downloads?.some(
      (download) =>
        download.state === "settling" &&
        download.itemId !== undefined &&
        recorded.has(download.itemId),
    );
  for (let check = 0; check < SETTLE_CHECKS && awaited(queried); check++) {
    await new Promise((resolve) => setTimeout(resolve, settleWaitMs));
    queried = await queryNative();
  }
  // Without the native list every in-flight download would look lost: nothing is
  // queued again or dropped then.
  const queryFailed = queried === undefined;
  const active = queried ?? [];
  // Read after the wait: a completion may have finalized a record meanwhile.
  const pending = getPendingDownloads();

  const restored: JobStatus[] = [];

  for (const record of pending) {
    // Settled or replaced while an earlier step waited: its files may be another download's.
    if (!isCurrent(record)) continue;

    // Native lists what runs before what is queued: with both there for one file, the queued
    // transfer is the newer start.
    const nativeTask = active.findLast(
      ({ itemId, destinationPath }) =>
        itemId === record.itemId &&
        (!destinationPath || isTransferOf(record, destinationPath)),
    );

    if (nativeTask?.state === "queued") {
      // The headers a queued task was enqueued with are gone (they must not be written to
      // the App Group container); behind a gateway it would 403, so re-arm it with them.
      const headers = getHeadersForUrl(record.inputUrl, {});
      if (!headers) {
        console.log(`[RECONCILE] Still queued natively: ${record.item.Name}`);
        restored.push(jobFromRecord(record, "queued"));
        continue;
      }

      console.log(
        `[RECONCILE] Re-arming queued download with headers: ${record.item.Name}`,
      );
      BackgroundDownloader.cancelQueuedDownload(record.inputUrl);
      if (await reEnqueue(record, headers)) {
        restored.push(jobFromRecord(record, "queued"));
      }
      continue;
    }

    // Still settling after the wait: its event is not coming (or not soon), so
    // it is treated as gone; native forgets the entry when it is queued again.
    if (nativeTask && nativeTask.state !== "settling") {
      console.log(`[RECONCILE] Still downloading: ${record.item.Name}`);
      updatePendingDownload(record.itemId, {
        status: "downloading",
        taskId: nativeTask.taskId,
      });
      restored.push(jobFromRecord(record, "downloading"));
      continue;
    }

    // A stored name with a path in it is never looked up; the record is dropped below.
    const file = isPlainFileName(record.videoFileName)
      ? new File(Paths.document, record.videoFileName)
      : undefined;
    if (file?.exists && (file.size ?? 0) > 0) {
      if (isDownloadIncomplete(file, record)) {
        writeToLog("WARN", "Downloaded file is cut short", {
          bytes: file.size,
        });
        removePendingDownload(record.itemId);
        deletePendingDownloadFiles(record);
        // Nothing else tells the user: the record is gone, and so is its card.
        await notifyDownloadFailure(
          record.itemId,
          record.item,
          cutShortReason(!!record.mediaSource.TranscodingUrl),
          t,
        );
        continue;
      }
      console.log(
        `[RECONCILE] Completed while app was dead: ${record.item.Name}`,
      );
      try {
        finishDownload(record, file.size ?? 0);
        onDataChange?.();
      } catch (error) {
        // The record stays for the next launch, and the other downloads still get their turn.
        writeErrorLog("Recording a finished download failed", error);
        await notifyDownloadFailure(
          record.itemId,
          record.item,
          notRecordedReason(error),
          t,
        );
      }
      continue;
    }

    if (queryFailed) {
      restored.push(jobFromRecord(record, record.status));
      continue;
    }

    // Native lost it: Android's queue dies with the process, and on iOS a
    // force quit cancels every task, as can a process death before a waiting
    // transcode had a task. A running one starts over: nobody asked it to stop.
    console.log(`[RECONCILE] Re-enqueueing: ${record.item.Name}`);
    if (await reEnqueue(record, getHeadersForUrl(record.inputUrl, {}))) {
      restored.push(jobFromRecord(record, "queued"));
    }
  }

  if (restored.length > 0) {
    setProcesses((prev) => {
      const known = new Set(prev.map((process) => process.id));
      return [
        ...prev,
        // A completion event may have removed a record during the native query.
        ...restored.filter(
          (process) => !known.has(process.id) && getPendingDownload(process.id),
        ),
      ];
    });
  }
}
