// The look-ahead cache (cache directory) and permanent music downloads (Documents).

import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { EventEmitter } from "eventemitter3";
import { Directory, File, Paths } from "expo-file-system";
import type { EventSubscription } from "expo-modules-core";
import { Platform } from "react-native";
import { AUDIO_STORAGE_INDEX_KEY } from "@/constants/Music";
import type {
  DownloadCompleteEvent as BGDownloadCompleteEvent,
  DownloadErrorEvent as BGDownloadErrorEvent,
} from "@/modules";
import { BackgroundDownloader } from "@/modules";
import { appDirectoryRebaser, safeNamePart } from "@/providers/Downloads/utils";
import { storage } from "@/utils/mmkv";
import type {
  AudioStorageIndex,
  DownloadCompleteEvent,
  DownloadErrorEvent,
  DownloadOptions,
  KeptSong,
  StoredTrackInfo,
} from "./types";

const AUDIO_CACHE_DIR = "streamyfin-audio-cache";
const AUDIO_PERMANENT_DIR = "streamyfin-audio";

const DEFAULT_MAX_CACHE_TRACKS = 10;
const DEFAULT_MAX_CACHE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

let configuredMaxCacheSizeBytes = DEFAULT_MAX_CACHE_SIZE_BYTES;

class AudioStorageEventEmitter extends EventEmitter<{
  complete: (event: DownloadCompleteEvent) => void;
  error: (event: DownloadErrorEvent) => void;
  /** A download began or was called off, or a stored track was deleted or got its details. */
  change: (event: { itemId: string }) => void;
}> {}

export const audioStorageEvents = new AudioStorageEventEmitter();

const activeDownloads = new Map<
  number,
  { itemId: string; permanent: boolean; item?: BaseItemDto }
>();

const downloadingItems = new Set<string>();

// User downloads only: the UI shows no spinner for the look-ahead cache.
const permanentDownloadingItems = new Map<string, BaseItemDto | undefined>();

let storageIndex: AudioStorageIndex | null = null;

let cacheDir: Directory | null = null;
let permanentDir: Directory | null = null;

let _completeSubscription: EventSubscription | null = null;
let _errorSubscription: EventSubscription | null = null;
let listenersSetup = false;

/**
 * Points every stored track at the directory it is in now: an iOS app update can move the
 * container. Android's never moves. Mutates and returns the index.
 */
function withCurrentContainerPaths(
  index: AudioStorageIndex,
): AudioStorageIndex {
  if (Platform.OS !== "ios") return index;
  const documents = Paths.document.uri;
  // A path is only rebased onto the directory it was in, so trying both is safe.
  const rebasers = [documents, Paths.cache.uri].map((directory) =>
    appDirectoryRebaser(directory, documents),
  );
  for (const track of Object.values(index.tracks)) {
    for (const rebase of rebasers) {
      track.localPath = rebase(track.localPath);
    }
  }
  return index;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object";

const hasPath = (track: unknown): track is StoredTrackInfo =>
  isRecord(track) && typeof track.localPath === "string";

const sizeOrZero = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

// TrackPlayer and the File constructor take a file:// URI.
const fileUriOf = (localPath: string) =>
  localPath.startsWith("file://") ? localPath : `file://${localPath}`;

/** What listing, playing and levelling a song offline needs; the rest of an item is large, or goes stale. */
const keptItem = (item: BaseItemDto): BaseItemDto => ({
  Id: item.Id,
  Name: item.Name,
  Type: item.Type,
  MediaType: item.MediaType,
  Album: item.Album,
  AlbumId: item.AlbumId,
  AlbumArtist: item.AlbumArtist,
  AlbumArtists: item.AlbumArtists,
  AlbumPrimaryImageTag: item.AlbumPrimaryImageTag,
  Artists: item.Artists,
  ArtistItems: item.ArtistItems,
  ImageTags: item.ImageTags,
  IndexNumber: item.IndexNumber,
  ParentIndexNumber: item.ParentIndexNumber,
  ParentId: item.ParentId,
  ProductionYear: item.ProductionYear,
  RunTimeTicks: item.RunTimeTicks,
  NormalizationGain: item.NormalizationGain,
  AlbumNormalizationGain: item.AlbumNormalizationGain,
});

const stopTrackingItem = (itemId: string) => {
  downloadingItems.delete(itemId);
  permanentDownloadingItems.delete(itemId);
};

/**
 * Keeps only tracks and fills what an older or damaged index lacks. Totals are summed again:
 * stored ones can count dropped entries, and eviction compares the cache total.
 */
function toStorageIndex(stored: Record<string, unknown>): AudioStorageIndex {
  const tracks: Record<string, StoredTrackInfo> = {};
  for (const [itemId, track] of Object.entries(
    isRecord(stored.tracks) ? stored.tracks : {},
  )) {
    if (hasPath(track)) {
      // Keyed by the index key: an older or damaged entry's own id can be missing or wrong.
      tracks[itemId] = { ...track, itemId, size: sizeOrZero(track.size) };
    }
  }
  let totalCacheSize = 0;
  let totalPermanentSize = 0;
  for (const track of Object.values(tracks)) {
    if (track.permanent) totalPermanentSize += track.size;
    else totalCacheSize += track.size;
  }
  return { ...stored, tracks, totalCacheSize, totalPermanentSize };
}

function getStorageIndex(): AudioStorageIndex {
  if (storageIndex) {
    return storageIndex;
  }

  let stored: unknown;
  try {
    const data = storage.getString(AUDIO_STORAGE_INDEX_KEY);
    if (data) {
      stored = JSON.parse(data);
    }
  } catch {
    // Unreadable: starts empty.
  }

  if (!isRecord(stored)) {
    storageIndex = {
      tracks: {},
      totalCacheSize: 0,
      totalPermanentSize: 0,
    };
    return storageIndex;
  }

  storageIndex = toStorageIndex(stored);
  try {
    withCurrentContainerPaths(storageIndex);
  } catch {
    // The paths stay as stored: an empty index would be saved over every track.
  }
  return storageIndex;
}

function saveStorageIndex(): void {
  if (storageIndex) {
    try {
      storage.set(AUDIO_STORAGE_INDEX_KEY, JSON.stringify(storageIndex));
    } catch {
      // The in-memory index stands until the next save.
    }
  }
}

async function ensureDirectories(): Promise<void> {
  try {
    if (!cacheDir) {
      cacheDir = new Directory(Paths.cache, AUDIO_CACHE_DIR);
      if (!cacheDir.exists) {
        await cacheDir.create();
      }
    }

    if (!permanentDir) {
      permanentDir = new Directory(Paths.document, AUDIO_PERMANENT_DIR);
      if (!permanentDir.exists) {
        await permanentDir.create();
      }
    }
  } catch (error) {
    console.warn("[AudioStorage] Failed to create directories:", error);
  }
}

export function setMaxCacheSizeMB(sizeMB: number): void {
  configuredMaxCacheSizeBytes = sizeMB * 1024 * 1024;
  console.log(
    `[AudioStorage] Max cache size set to ${sizeMB}MB (${configuredMaxCacheSizeBytes} bytes)`,
  );
}

export async function initAudioStorage(): Promise<void> {
  console.log("[AudioStorage] Initializing...");
  try {
    await ensureDirectories();
    getStorageIndex();
    setupEventListeners();
    console.log("[AudioStorage] Initialization complete");
  } catch (error) {
    console.warn("[AudioStorage] Initialization error:", error);
  }
}

function setupEventListeners(): void {
  if (listenersSetup) return;
  listenersSetup = true;

  try {
    console.log("[AudioStorage] Setting up event listeners...");

    _completeSubscription = BackgroundDownloader.addCompleteListener(
      (event: BGDownloadCompleteEvent) => {
        console.log(
          `[AudioStorage] Complete event received: taskId=${event.taskId}, activeDownloads=${JSON.stringify([...activeDownloads.entries()])}`,
        );
        const downloadInfo = activeDownloads.get(event.taskId);
        if (!downloadInfo) {
          console.log(
            `[AudioStorage] Ignoring complete event for unknown taskId: ${event.taskId}`,
          );
          return; // Not an audio download
        }

        handleDownloadComplete(event, downloadInfo);
      },
    );

    _errorSubscription = BackgroundDownloader.addErrorListener(
      (event: BGDownloadErrorEvent) => {
        console.log(
          `[AudioStorage] Error event received: taskId=${event.taskId}, error=${event.error}`,
        );
        const downloadInfo = activeDownloads.get(event.taskId);
        if (!downloadInfo) return; // Not an audio download

        handleDownloadError(event, downloadInfo);
      },
    );

    console.log("[AudioStorage] Event listeners set up successfully");
  } catch (error) {
    console.warn("[AudioStorage] Failed to setup event listeners:", error);
    listenersSetup = false;
  }
}

async function handleDownloadComplete(
  event: BGDownloadCompleteEvent,
  downloadInfo: { itemId: string; permanent: boolean; item?: BaseItemDto },
): Promise<void> {
  const { itemId, permanent, item } = downloadInfo;

  try {
    const file = new File(`file://${event.filePath}`);
    const fileInfo = file.info();
    const size = fileInfo.size || 0;

    const index = getStorageIndex();

    const trackInfo: StoredTrackInfo = {
      itemId,
      localPath: event.filePath,
      size,
      storedAt: Date.now(),
      permanent,
      ...(item ? { item } : {}),
    };

    index.tracks[itemId] = trackInfo;

    if (permanent) {
      index.totalPermanentSize += size;
    } else {
      index.totalCacheSize += size;
    }

    saveStorageIndex();

    console.log(
      `[AudioStorage] Downloaded ${itemId} (${(size / 1024 / 1024).toFixed(1)}MB, permanent=${permanent})`,
    );

    audioStorageEvents.emit("complete", {
      itemId,
      localPath: event.filePath,
      permanent,
    });

    activeDownloads.delete(event.taskId);
    stopTrackingItem(itemId);

    if (!permanent) {
      evictCacheIfNeeded().catch(() => {
        // The next cache download evicts again.
      });
    }
  } catch (error) {
    console.error(`[AudioStorage] Error handling download complete:`, error);
    activeDownloads.delete(event.taskId);
    stopTrackingItem(itemId);
  }
}

function handleDownloadError(
  event: BGDownloadErrorEvent,
  downloadInfo: { itemId: string; permanent: boolean },
): void {
  const { itemId } = downloadInfo;

  console.error(`[AudioStorage] Download failed for ${itemId}:`, event.error);

  audioStorageEvents.emit("error", {
    itemId,
    error: event.error,
  });

  activeDownloads.delete(event.taskId);
  stopTrackingItem(itemId);
}

/** The stored track's file:// URI, permanent or cached, or null. */
export function getLocalPath(itemId: string | undefined): string | null {
  if (!itemId) return null;

  try {
    const index = getStorageIndex();
    const info = index.tracks[itemId];

    if (info) {
      try {
        const fileUri = fileUriOf(info.localPath);
        const file = new File(fileUri);
        if (file.exists) {
          return fileUri;
        }
      } catch {
        if (info.permanent) {
          index.totalPermanentSize -= info.size;
        } else {
          index.totalCacheSize -= info.size;
        }
        delete index.tracks[itemId];
        saveStorageIndex();
      }
    }
  } catch {
    // Treated as not stored.
  }

  return null;
}

/** Any download, the look-ahead cache's included. */
export function isDownloading(itemId: string | undefined): boolean {
  if (!itemId) return false;
  return downloadingItems.has(itemId);
}

/** A user download in progress, for the UI's spinner. */
export function isPermanentDownloading(itemId: string | undefined): boolean {
  if (!itemId) return false;
  return permanentDownloadingItems.has(itemId);
}

export function isPermanentlyDownloaded(itemId: string | undefined): boolean {
  if (!itemId) return false;

  try {
    const index = getStorageIndex();
    const info = index.tracks[itemId];

    if (info?.permanent) {
      try {
        const file = new File(fileUriOf(info.localPath));
        if (file.exists) {
          return true;
        }
      } catch {
        // Not on disk.
      }
    }
  } catch {
    // Treated as not stored.
  }

  return false;
}

export function isCached(itemId: string | undefined): boolean {
  if (!itemId) return false;

  try {
    const index = getStorageIndex();
    const info = index.tracks[itemId];

    if (info && !info.permanent) {
      try {
        const file = new File(fileUriOf(info.localPath));
        if (file.exists) {
          return true;
        }
        console.log(
          `[AudioStorage] Cleaning up stale cache entry: ${itemId} (file missing)`,
        );
        index.totalCacheSize -= info.size;
        delete index.tracks[itemId];
        saveStorageIndex();
      } catch {
        index.totalCacheSize -= info.size;
        delete index.tracks[itemId];
        saveStorageIndex();
      }
    }
  } catch {
    // Treated as not stored.
  }

  return false;
}

export async function downloadTrack(
  itemId: string,
  url: string,
  options: DownloadOptions = { permanent: false },
): Promise<void> {
  const { permanent } = options;

  if (isDownloading(itemId)) {
    return;
  }

  if (isPermanentlyDownloaded(itemId)) {
    return;
  }

  if (permanent && isCached(itemId)) {
    console.log(
      `[AudioStorage] Upgrading cached track to permanent: ${itemId}`,
    );
    await deleteTrack(itemId);
  }

  if (!permanent && getLocalPath(itemId)) {
    return;
  }

  setupEventListeners();

  await ensureDirectories();

  const targetDir = permanent ? permanentDir : cacheDir;

  if (!targetDir) {
    console.warn("[AudioStorage] Target directory not initialized");
    return;
  }

  // The id and container are the server's and native overwrites the path, so both are cleaned.
  const extension = safeNamePart(options.container?.toLowerCase() || "m4a");
  const filename = `${safeNamePart(itemId)}.${extension}`;
  const destinationPath =
    `${targetDir.uri.replace(/\/$/, "")}/${filename}`.replace("file://", "");

  console.log(
    `[AudioStorage] Starting download: ${itemId} (permanent=${permanent})`,
  );

  const item = permanent && options.item ? keptItem(options.item) : undefined;
  try {
    downloadingItems.add(itemId);
    if (permanent) {
      permanentDownloadingItems.set(itemId, item);
    }
    audioStorageEvents.emit("change", { itemId });
    const taskId = await BackgroundDownloader.startDownload(
      url,
      destinationPath,
      undefined,
      options.headers,
    );
    activeDownloads.set(taskId, { itemId, permanent, item });
    console.log(
      `[AudioStorage] Download started with taskId=${taskId}, tracking ${activeDownloads.size} downloads`,
    );
  } catch (error) {
    console.error(`[AudioStorage] Failed to start download:`, error);
    stopTrackingItem(itemId);
    audioStorageEvents.emit("change", { itemId });
  }
}

export function cancelDownload(itemId: string): void {
  for (const [taskId, info] of activeDownloads.entries()) {
    if (info.itemId === itemId) {
      try {
        BackgroundDownloader.cancelDownload(taskId);
      } catch {
        // Untracked either way.
      }
      activeDownloads.delete(taskId);
      stopTrackingItem(itemId);
      audioStorageEvents.emit("change", { itemId });
      console.log(`[AudioStorage] Cancelled download: ${itemId}`);
      break;
    }
  }
}

/** Every song downloaded to keep, and the ones on their way. */
export function keptSongs(): KeptSong[] {
  const songs: KeptSong[] = [];
  const { tracks } = getStorageIndex();
  for (const { itemId, size, permanent, item } of Object.values(tracks)) {
    if (permanent) songs.push({ itemId, size, downloading: false, item });
  }
  for (const [itemId, item] of permanentDownloadingItems) {
    if (tracks[itemId]?.permanent) continue;
    songs.push({ itemId, size: 0, downloading: true, item });
  }
  return songs;
}

/** Adds what the songs are to downloads made before it was kept with them. */
export function describeKeptSongs(items: readonly BaseItemDto[]): void {
  const { tracks } = getStorageIndex();
  const described = items.filter((item) => {
    const track = item.Id ? tracks[item.Id] : undefined;
    if (!track?.permanent) return false;
    track.item = keptItem(item);
    return true;
  });
  if (described.length === 0) return;
  saveStorageIndex();
  audioStorageEvents.emit("change", { itemId: described[0].Id as string });
}

export async function deleteTrack(itemId: string): Promise<void> {
  const index = getStorageIndex();
  const info = index.tracks[itemId];

  if (!info) return;

  try {
    const file = new File(fileUriOf(info.localPath));
    if (file.exists) {
      await file.delete();
    }
  } catch (error) {
    console.warn(`[AudioStorage] Failed to delete file:`, error);
  }

  if (info.permanent) {
    index.totalPermanentSize -= info.size;
  } else {
    index.totalCacheSize -= info.size;
  }
  delete index.tracks[itemId];
  saveStorageIndex();
  audioStorageEvents.emit("change", { itemId });

  console.log(`[AudioStorage] Deleted track: ${itemId}`);
}

async function evictCacheIfNeeded(
  maxTracks: number = DEFAULT_MAX_CACHE_TRACKS,
  maxSizeBytes: number = configuredMaxCacheSizeBytes,
): Promise<void> {
  const index = getStorageIndex();

  const cacheEntries = Object.values(index.tracks)
    .filter((t) => !t.permanent)
    .sort((a, b) => a.storedAt - b.storedAt);

  while (
    cacheEntries.length > maxTracks ||
    index.totalCacheSize > maxSizeBytes
  ) {
    const oldest = cacheEntries.shift();
    if (!oldest) break;

    console.log(
      `[AudioStorage] Evicting cache entry: ${oldest.itemId} (${(oldest.size / 1024 / 1024).toFixed(1)}MB)`,
    );

    try {
      const file = new File(fileUriOf(oldest.localPath));
      if (file.exists) {
        await file.delete();
      }
    } catch {
      // Off the index regardless.
    }

    index.totalCacheSize -= oldest.size;
    delete index.tracks[oldest.itemId];
  }

  saveStorageIndex();
}

export async function clearCache(): Promise<void> {
  const index = getStorageIndex();

  const cacheEntries = Object.values(index.tracks).filter((t) => !t.permanent);

  for (const entry of cacheEntries) {
    try {
      const file = new File(fileUriOf(entry.localPath));
      if (file.exists) {
        await file.delete();
      }
    } catch {
      // Off the index regardless.
    }
    delete index.tracks[entry.itemId];
  }

  index.totalCacheSize = 0;
  saveStorageIndex();

  console.log(`[AudioStorage] Cache cleared`);
}

export async function clearPermanentDownloads(): Promise<void> {
  const index = getStorageIndex();

  const permanentEntries = Object.values(index.tracks).filter(
    (t) => t.permanent,
  );

  for (const entry of permanentEntries) {
    try {
      const file = new File(fileUriOf(entry.localPath));
      if (file.exists) {
        await file.delete();
      }
    } catch {
      // Off the index regardless.
    }
    delete index.tracks[entry.itemId];
  }

  index.totalPermanentSize = 0;
  saveStorageIndex();
  for (const { itemId } of permanentEntries) {
    audioStorageEvents.emit("change", { itemId });
  }

  console.log(`[AudioStorage] Permanent downloads cleared`);
}

export function getStorageStats(): {
  cacheCount: number;
  cacheSize: number;
  permanentCount: number;
  permanentSize: number;
} {
  const index = getStorageIndex();
  const entries = Object.values(index.tracks);

  return {
    cacheCount: entries.filter((t) => !t.permanent).length,
    cacheSize: index.totalCacheSize,
    permanentCount: entries.filter((t) => t.permanent).length,
    permanentSize: index.totalPermanentSize,
  };
}
