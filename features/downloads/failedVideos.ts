// Failed video downloads kept for Retry: the engine forgets them in seconds.
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { Bitrate } from "@/components/BitrateSelector";
import {
  FAILED_VIDEO_DOWNLOADS_LIMIT,
  FAILED_VIDEO_DOWNLOADS_STORAGE_KEY,
} from "@/constants/DownloadsHub";
import type { JobStatus } from "@/providers/Downloads/types";
import { storage } from "@/utils/mmkv";
import type { FailedVideo } from "./model";

/** What a retry passes to the engine's `startBackgroundDownload`. */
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

/** One that cannot start (no stream, no space, an error) fails again. */
export const retryFailedVideo = async (
  entry: FailedVideoEntry,
  startAgain: (entry: FailedVideoEntry) => Promise<string>,
): Promise<void> => {
  failedVideos.remove(entry.itemId);
  // The old reason is not why the retry failed.
  const { waitsFor: _, failure: __, ...failed } = entry;
  try {
    const result = await startAgain(entry);
    if (result === "no_space") {
      failedVideos.put({ ...failed, failure: "no_space" });
    } else if (result !== "started") failedVideos.put(failed);
  } catch {
    // The engine told the user and logged it.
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
  add(process: JobStatus) {
    const entry: FailedVideoEntry = {
      itemId: process.id,
      failedAt: new Date().toISOString(),
      item: process.item as BaseItemDto,
      failure: process.failure,
      inputUrl: process.inputUrl,
      mediaSource: process.mediaSource,
      maxBitrate: process.maxBitrate,
      audioStreamIndex: process.audioStreamIndex,
      subtitleStreamIndex: process.subtitleStreamIndex,
    };
    write([...entries.filter((e) => e.itemId !== process.id), entry]);
  },
  put(entry: FailedVideoEntry) {
    write([...entries.filter((e) => e.itemId !== entry.itemId), entry]);
  },
  remove(itemId: string) {
    if (!entries.some((entry) => entry.itemId === itemId)) return;
    write(entries.filter((entry) => entry.itemId !== itemId));
  },
  /** Failures since `since` were the network going; they wait for `kind`. */
  markWaiting(kind: "wifi" | "network", since: number) {
    let changed = false;
    const next = entries.map((entry) => {
      if (entry.waitsFor || Date.parse(entry.failedAt) < since) return entry;
      changed = true;
      return { ...entry, waitsFor: kind };
    });
    if (changed) write(next);
  },
  waiting(): FailedVideoEntry[] {
    return entries.filter((entry) => entry.waitsFor);
  },
  prune(isBack: (itemId: string) => boolean) {
    const next = entries.filter((entry) => !isBack(entry.itemId));
    if (next.length !== entries.length) write(next);
  },
  reload() {
    entries = read();
    version += 1;
  },
};
