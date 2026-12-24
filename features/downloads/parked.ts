/**
 * The video engine's pause, built from outside it: parking moves the pending
 * record here (MMKV) first, then cancels the transfer, so the engine's handlers
 * leave the files the start wrote. Resuming re-enqueues it from byte 0.
 */
import { BackgroundDownloader } from "@/modules";
import { processesAtom } from "@/providers/DownloadProvider";
import { cancelTransfer } from "@/providers/Downloads/cancelledTransfers";
import { deletePendingDownloadFiles } from "@/providers/Downloads/fileOperations";
import { clearSpeedData } from "@/providers/Downloads/hooks/useDownloadSpeedCalculator";
import {
  getPendingDownload,
  type PendingDownload,
  pendingDownloadFileUri,
  removePendingDownload,
  savePendingDownload,
  updatePendingDownload,
} from "@/providers/Downloads/pendingDownloads";
import type { JobStatus } from "@/providers/Downloads/types";
import { uriToFilePath } from "@/providers/Downloads/utils";
import { apiAtom } from "@/utils/atoms/api";
import {
  getHeadersForUrl,
  getJellyfinHeadersForUrl,
} from "@/utils/customHeaders";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { store } from "@/utils/store";
import type { ParkReason } from "./model";
import { parkedEntries, parkedStore, writeParked } from "./parkedStore";

export { parkedStore };

const setReason = (itemId: string, reason: ParkReason) => {
  const entry = parkedEntries()[itemId];
  if (!entry || entry.reason === reason) return;
  writeParked({ ...parkedEntries(), [itemId]: { ...entry, reason } });
};

const dropProcess = (itemId: string) => {
  store.set(processesAtom, (prev) =>
    prev.filter((process) => process.id !== itemId),
  );
  clearSpeedData(itemId);
};

/**
 * False when a start still writing its assets has no record yet (it is parked
 * at its started event). `taskId` wins over the record's: a started event can
 * come before the engine writes it down.
 */
export const parkVideo = (
  itemId: string,
  reason: ParkReason,
  taskId?: number,
): boolean => {
  if (parkedEntries()[itemId]) {
    // A user's pause outranks the others.
    if (reason === "user" || parkedEntries()[itemId].reason !== "user") {
      setReason(itemId, reason);
    }
    return true;
  }
  const record = getPendingDownload(itemId);
  if (!record) return false;
  const process = store.get(processesAtom).find((job) => job.id === itemId);
  const { taskId: recordTask, ...rest } = record;
  writeParked({
    ...parkedEntries(),
    [itemId]: {
      record: { ...rest, status: "queued" },
      reason,
      parkedAt: new Date().toISOString(),
      ...(process?.bytesDownloaded
        ? { bytesDone: process.bytesDownloaded }
        : {}),
    },
  });
  // Out of the engine's store before the cancel, so its handlers ignore it.
  removePendingDownload(itemId);
  const task = taskId ?? recordTask;
  if (task !== undefined && task !== -1) {
    cancelTransfer(task);
  }
  // One still in native's queue has no task yet; cancelling by URL is harmless
  // for a started one.
  BackgroundDownloader.cancelQueuedDownload(record.inputUrl);
  dropProcess(itemId);
  writeInfoLog(`Video download parked (${reason})`);
  return true;
};

const jobFromRecord = (record: PendingDownload): JobStatus => ({
  id: record.itemId,
  inputUrl: record.inputUrl,
  item: record.item,
  itemId: record.itemId,
  deviceId: record.deviceId,
  progress: 0,
  status: "queued",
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
});

const headersFor = (url: string) =>
  getJellyfinHeadersForUrl(url, store.get(apiAtom)?.basePath) ??
  getHeadersForUrl(url, {});

/**
 * A download started again in the meantime owns the record and files; the
 * parked copy is only forgotten.
 */
export const resumeVideo = async (itemId: string): Promise<boolean> => {
  const entry = parkedEntries()[itemId];
  if (!entry) return false;
  const { [itemId]: _, ...rest } = parkedEntries();
  writeParked(rest);
  if (getPendingDownload(itemId)) return false;

  const record: PendingDownload = {
    ...entry.record,
    status: "queued",
    enqueuedAt: new Date().toISOString(),
  };
  savePendingDownload(record);
  store.set(processesAtom, (prev) =>
    prev.some((job) => job.id === itemId)
      ? prev
      : [...prev, jobFromRecord(record)],
  );
  try {
    // Native staged the cancelled transfer elsewhere and removed it.
    const taskId = await BackgroundDownloader.enqueueDownload(
      record.inputUrl,
      uriToFilePath(pendingDownloadFileUri(record)),
      record.activityMetadata,
      headersFor(record.inputUrl),
    );
    if (taskId !== -1 && getPendingDownload(itemId)) {
      updatePendingDownload(itemId, { status: "downloading", taskId });
      store.set(processesAtom, (prev) =>
        prev.map((job) =>
          job.id === itemId && job.status === "queued"
            ? { ...job, status: "downloading", startTime: new Date() }
            : job,
        ),
      );
    }
    return true;
  } catch (error) {
    // Parked again as the user's, so they can retry or cancel it.
    writeErrorLog("Resuming a parked download failed", error);
    removePendingDownload(itemId);
    dropProcess(itemId);
    writeParked({ ...parkedEntries(), [itemId]: { ...entry, reason: "user" } });
    return false;
  }
};

export const cancelParkedVideo = (itemId: string) => {
  const entry = parkedEntries()[itemId];
  if (!entry) return;
  const { [itemId]: _, ...rest } = parkedEntries();
  writeParked(rest);
  // Started again since: the files are the new start's.
  if (getPendingDownload(itemId)) return;
  deletePendingDownloadFiles(entry.record);
};

/** A download started again while parked: its new record wins. */
export const forgetParkedIfRestarted = () => {
  const restarted = Object.keys(parkedEntries()).filter((itemId) =>
    getPendingDownload(itemId),
  );
  if (restarted.length === 0) return;
  const next = { ...parkedEntries() };
  for (const itemId of restarted) delete next[itemId];
  writeParked(next);
};
