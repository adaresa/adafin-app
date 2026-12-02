/**
 * Video downloads the hub took off the network: paused by the user, held by
 * Pause all, or waiting for Wi-Fi where native cannot hold them
 * (`cellular.ts`). Upstream's video engine has no pause; this gives it one
 * without changing it, from the pieces it exports.
 *
 * - **Park**: the download's pending record moves here (MMKV, so it outlives
 *   the app being killed), then the native transfer is cancelled. With the
 *   record gone first, upstream's event handlers take the cancellation for
 *   someone else's and leave the subtitles, trickplay sheets and segments the
 *   start wrote in place; its launch reconciliation never sees it.
 * - **Resume**: the record goes back to upstream's store and to native's
 *   queue, as upstream's own reconciliation re-enqueues one, with a job on
 *   screen. The transfer begins again from the start: neither native module
 *   keeps resume data.
 * - **Cancel**: the files the start wrote are deleted with the record.
 */
import { PARKED_VIDEO_DOWNLOADS_STORAGE_KEY } from "@/adafin/constants";
import { BackgroundDownloader } from "@/modules";
import { processesAtom } from "@/providers/DownloadProvider";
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
import { logAndCaptureError, writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import type { ParkedVideo, ParkReason } from "./model";

interface ParkedEntry {
  record: PendingDownload;
  reason: ParkReason;
  parkedAt: string;
  bytesDone?: number;
}

type Entries = Record<string, ParkedEntry>;

const read = (): Entries => {
  try {
    const raw = storage.getString(PARKED_VIDEO_DOWNLOADS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Entries)
      : {};
  } catch {
    return {};
  }
};

let entries: Entries = read();
let version = 0;
const listeners = new Set<() => void>();

const write = (next: Entries) => {
  entries = next;
  version += 1;
  if (Object.keys(next).length === 0) {
    storage.remove(PARKED_VIDEO_DOWNLOADS_STORAGE_KEY);
  } else {
    storage.set(PARKED_VIDEO_DOWNLOADS_STORAGE_KEY, JSON.stringify(next));
  }
  for (const listener of listeners) listener();
};

export const parkedStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get version() {
    return version;
  },
  list(): ParkedVideo[] {
    return Object.values(entries).map((entry) => ({
      itemId: entry.record.itemId,
      reason: entry.reason,
      parkedAt: entry.parkedAt,
      item: entry.record.item,
      bytesDone: entry.bytesDone,
    }));
  },
  has(itemId: string) {
    return itemId in entries;
  },
  /** For tests: the store as it would load after a relaunch. */
  reload() {
    entries = read();
    version += 1;
  },
};

const setReason = (itemId: string, reason: ParkReason) => {
  const entry = entries[itemId];
  if (!entry || entry.reason === reason) return;
  write({ ...entries, [itemId]: { ...entry, reason } });
};

const dropProcess = (itemId: string) => {
  store.set(processesAtom, (prev) =>
    prev.filter((process) => process.id !== itemId),
  );
  clearSpeedData(itemId);
};

/**
 * Takes one download off the network. Returns false when there is nothing to
 * park: a start still writing its assets has no record yet (the hub parks it
 * at its started event).
 *
 * @param taskId the native task, when the caller knows it better than the
 *   record (a started event can come before upstream writes it down).
 */
export const parkVideo = (
  itemId: string,
  reason: ParkReason,
  taskId?: number,
): boolean => {
  if (entries[itemId]) {
    // Already off the network. A user's pause outranks the others.
    if (reason === "user" || entries[itemId].reason !== "user") {
      setReason(itemId, reason);
    }
    return true;
  }
  const record = getPendingDownload(itemId);
  if (!record) return false;
  const process = store.get(processesAtom).find((job) => job.id === itemId);
  const { taskId: recordTask, ...rest } = record;
  write({
    ...entries,
    [itemId]: {
      record: { ...rest, status: "queued" },
      reason,
      parkedAt: new Date().toISOString(),
      ...(process?.bytesDownloaded
        ? { bytesDone: process.bytesDownloaded }
        : {}),
    },
  });
  // Out of upstream's store before the cancel, so its handlers ignore it.
  removePendingDownload(itemId);
  const task = taskId ?? recordTask;
  if (task !== undefined && task !== -1) {
    BackgroundDownloader.cancelDownload(task);
  }
  // A download still waiting in native's queue has no task yet; cancelling
  // by URL is harmless for one that has started.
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
 * Puts a parked download back in native's queue. A download the user
 * started again in the meantime owns the record and the files now; the
 * parked copy is only forgotten.
 */
export const resumeVideo = async (itemId: string): Promise<boolean> => {
  const entry = entries[itemId];
  if (!entry) return false;
  const { [itemId]: _, ...rest } = entries;
  write(rest);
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
    // Native staged the cancelled transfer away from the destination (iOS a
    // temp file, Android `.part`) and removed it, so nothing there passes
    // for a finished download.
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
    // Back off the network, so the user can try again or cancel it.
    logAndCaptureError("Resuming a parked download failed", error, {
      itemType: record.item?.Type,
    });
    removePendingDownload(itemId);
    dropProcess(itemId);
    write({ ...entries, [itemId]: { ...entry, reason: "user" } });
    return false;
  }
};

/** Forgets a parked download and deletes what its start wrote. */
export const cancelParkedVideo = (itemId: string) => {
  const entry = entries[itemId];
  if (!entry) return;
  const { [itemId]: _, ...rest } = entries;
  write(rest);
  // Started again since: the files are the new start's.
  if (getPendingDownload(itemId)) return;
  deletePendingDownloadFiles(entry.record);
};

/** A download started again while parked: its new record wins. */
export const forgetParkedIfRestarted = () => {
  const restarted = Object.keys(entries).filter((itemId) =>
    getPendingDownload(itemId),
  );
  if (restarted.length === 0) return;
  const next = { ...entries };
  for (const itemId of restarted) delete next[itemId];
  write(next);
};
