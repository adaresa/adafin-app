import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { File, Paths } from "expo-file-system";
import type { Bitrate } from "@/components/BitrateSelector";
import type { DownloadActivityMetadata } from "@/modules/background-downloader";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { addDownloadedItem } from "./database";
import type { DownloadedItem, MediaTimeSegment, TrickPlayData } from "./types";
import { isPlainFileName } from "./utils";

/**
 * Persisted record of an in-flight download, written at enqueue and removed on completion. Native
 * keeps transferring after the app is killed, so everything the final `DownloadedItem` needs is
 * kept here (the size is read from the file) for `useDownloadReconciliation` to finish it later.
 */
export interface PendingDownload {
  /** The record key, and how native events are matched back. */
  itemId: string;
  /** `queued` until the native started event fires, then `downloading`. */
  status: "queued" | "downloading";
  enqueuedAt: string;
  taskId?: number;
  /**
   * Whether the response said how long it is, from its first progress event. Kept because a file
   * that finished while JS was dead is judged after the relaunch.
   */
  hasContentLength?: boolean;
  inputUrl: string;
  /** Never an absolute path: the iOS container path changes between app updates. */
  videoFileName: string;
  item: BaseItemDto;
  mediaSource: MediaSourceInfo;
  maxBitrate: Bitrate;
  deviceId: string;
  trickPlayData?: TrickPlayData;
  introSegments?: MediaTimeSegment[];
  creditSegments?: MediaTimeSegment[];
  recapSegments?: MediaTimeSegment[];
  commercialSegments?: MediaTimeSegment[];
  previewSegments?: MediaTimeSegment[];
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  /** Reused when re-enqueueing after a relaunch. */
  activityMetadata?: DownloadActivityMetadata;
}

const PENDING_DOWNLOADS_KEY = "downloads.pending.v1.json";

// readAll runs on every call, so corruption is logged once per session.
let reportedCorruptStore = false;

function readAll(): Record<string, PendingDownload> {
  const raw = storage.getString(PENDING_DOWNLOADS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, PendingDownload>;
  } catch (error) {
    // Falling back to {} forgets every in-flight download, so make it visible.
    if (!reportedCorruptStore) {
      reportedCorruptStore = true;
      writeErrorLog("Pending-downloads store is corrupt", error);
    }
    return {};
  }
}

function writeAll(records: Record<string, PendingDownload>): void {
  storage.set(PENDING_DOWNLOADS_KEY, JSON.stringify(records));
}

export function getPendingDownloads(): PendingDownload[] {
  return Object.values(readAll());
}

export function getPendingDownload(
  itemId: string,
): PendingDownload | undefined {
  return readAll()[itemId];
}

export function savePendingDownload(record: PendingDownload): void {
  const records = readAll();
  records[record.itemId] = record;
  writeAll(records);
}

export function updatePendingDownload(
  itemId: string,
  patch: Partial<PendingDownload>,
): void {
  const records = readAll();
  const existing = records[itemId];
  if (!existing) return;
  records[itemId] = { ...existing, ...patch };
  writeAll(records);
}

export function removePendingDownload(itemId: string): void {
  const records = readAll();
  if (!(itemId in records)) return;
  delete records[itemId];
  writeAll(records);
}

/**
 * Where native writes the video. Throws when the stored name is not a plain file name, as an old
 * record's can be.
 */
export function pendingDownloadFileUri(record: PendingDownload): string {
  if (!isPlainFileName(record.videoFileName)) {
    throw new Error("Pending download has an unsafe video file name");
  }
  return new File(Paths.document, record.videoFileName).uri;
}

/**
 * Whether a native transfer to `filePath` is the one `record` waits for: one version of an item
 * can be cancelled and another started before native lets go of the first. Only the name counts,
 * since an update can move the iOS container.
 */
export function isTransferOf(
  record: PendingDownload,
  filePath: string,
): boolean {
  return filePath.split("/").pop() === record.videoFileName;
}

/**
 * Moves a pending record into the downloads database. `isTranscoded` comes from live progress
 * events (no Content-Length); after a relaunch a TranscodingUrl is the fallback. Returns the
 * download it replaced, whose files `finishDownload` removes.
 */
export function finalizePendingDownload(
  record: PendingDownload,
  videoFileSize: number,
  isTranscoded?: boolean,
): DownloadedItem | undefined {
  const downloadedItem: DownloadedItem = {
    item: record.item,
    mediaSource: record.mediaSource,
    videoFilePath: pendingDownloadFileUri(record),
    videoFileSize,
    videoFileName: record.videoFileName,
    trickPlayData: record.trickPlayData,
    introSegments: record.introSegments,
    creditSegments: record.creditSegments,
    recapSegments: record.recapSegments,
    commercialSegments: record.commercialSegments,
    previewSegments: record.previewSegments,
    userData: {
      audioStreamIndex: record.audioStreamIndex ?? 0,
      subtitleStreamIndex: record.subtitleStreamIndex ?? -1,
      isTranscoded: isTranscoded ?? !!record.mediaSource.TranscodingUrl,
    },
  };

  const replaced = addDownloadedItem(downloadedItem);
  removePendingDownload(record.itemId);

  return replaced;
}
