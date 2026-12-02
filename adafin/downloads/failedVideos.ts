/**
 * Video downloads that failed, kept for Retry. Upstream's engine shows a
 * failure for a few seconds and forgets it, with its record and files gone;
 * the hub notes what the start needs before the job leaves, so Downloads can
 * show it as failed until the user retries or removes it (design brief §4.5:
 * failed, retry).
 */
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  FAILED_VIDEO_DOWNLOADS_LIMIT,
  FAILED_VIDEO_DOWNLOADS_STORAGE_KEY,
} from "@/adafin/constants";
import type { Bitrate } from "@/components/BitrateSelector";
import type { JobStatus } from "@/providers/Downloads/types";
import { storage } from "@/utils/mmkv";
import type { FailedVideo } from "./model";

/** What a retry passes to upstream's `startBackgroundDownload`. */
export interface FailedVideoEntry extends FailedVideo {
  inputUrl: string;
  mediaSource: MediaSourceInfo;
  maxBitrate: Bitrate;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
}

const read = (): FailedVideoEntry[] => {
  try {
    const raw = storage.getString(FAILED_VIDEO_DOWNLOADS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as FailedVideoEntry[]) : [];
  } catch {
    return [];
  }
};

let entries: FailedVideoEntry[] = read();
let version = 0;
const listeners = new Set<() => void>();

const write = (next: FailedVideoEntry[]) => {
  entries = next.slice(-FAILED_VIDEO_DOWNLOADS_LIMIT);
  version += 1;
  if (entries.length === 0) storage.remove(FAILED_VIDEO_DOWNLOADS_STORAGE_KEY);
  else storage.set(FAILED_VIDEO_DOWNLOADS_STORAGE_KEY, JSON.stringify(entries));
  for (const listener of listeners) listener();
};

/**
 * Starts a failed download again through `startAgain`; one that cannot start
 * (no stream, no space, an error) shows as failed again.
 */
export const retryFailedVideo = async (
  entry: FailedVideoEntry,
  startAgain: (entry: FailedVideoEntry) => Promise<string>,
): Promise<void> => {
  failedVideos.remove(entry.itemId);
  const { waitsFor: _, ...failed } = entry;
  try {
    if ((await startAgain(entry)) !== "started") failedVideos.put(failed);
  } catch {
    // Upstream told the user and logged it.
    failedVideos.put(failed);
  }
};

export const failedVideos = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get version() {
    return version;
  },
  list(): readonly FailedVideoEntry[] {
    return entries;
  },
  get(itemId: string) {
    return entries.find((entry) => entry.itemId === itemId);
  },
  /** Notes a job upstream reported failed. */
  add(process: JobStatus) {
    const entry: FailedVideoEntry = {
      itemId: process.id,
      failedAt: new Date().toISOString(),
      item: process.item as BaseItemDto,
      inputUrl: process.inputUrl,
      mediaSource: process.mediaSource,
      maxBitrate: process.maxBitrate,
      audioStreamIndex: process.audioStreamIndex,
      subtitleStreamIndex: process.subtitleStreamIndex,
    };
    write([...entries.filter((e) => e.itemId !== process.id), entry]);
  },
  /** Puts an entry back, as it was (a retry that could not start). */
  put(entry: FailedVideoEntry) {
    write([...entries.filter((e) => e.itemId !== entry.itemId), entry]);
  },
  remove(itemId: string) {
    if (!entries.some((entry) => entry.itemId === itemId)) return;
    write(entries.filter((entry) => entry.itemId !== itemId));
  },
  /**
   * Failures from `since` on were the network going away under them, not the
   * download: they wait for `kind` instead of showing as failed.
   */
  markWaiting(kind: "wifi" | "network", since: number) {
    let changed = false;
    const next = entries.map((entry) => {
      if (entry.waitsFor || Date.parse(entry.failedAt) < since) return entry;
      changed = true;
      return { ...entry, waitsFor: kind };
    });
    if (changed) write(next);
  },
  /** Those waiting for the network, for a retry once it allows them. */
  waiting(): FailedVideoEntry[] {
    return entries.filter((entry) => entry.waitsFor);
  },
  /** Forgets failures of items that are downloading or downloaded again. */
  prune(isBack: (itemId: string) => boolean) {
    const next = entries.filter((entry) => !isBack(entry.itemId));
    if (next.length !== entries.length) write(next);
  },
  reload() {
    entries = read();
    version += 1;
  },
};
