// The downloads parked by ./parked, apart from it so that a page can follow them
// without loading the native downloader.
import { PARKED_VIDEO_DOWNLOADS_STORAGE_KEY } from "@/constants/DownloadsHub";
import type { PendingDownload } from "@/providers/Downloads/pendingDownloads";
import { storage } from "@/utils/mmkv";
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
export const parkedEntries = (): Entries => entries;
let version = 0;
const listeners = new Set<() => void>();

export const writeParked = (next: Entries) => {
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
  get(itemId: string): { reason: ParkReason } | undefined {
    return entries[itemId];
  },
  /** For tests: the store as it would load after a relaunch. */
  reload() {
    entries = read();
    version += 1;
  },
};
