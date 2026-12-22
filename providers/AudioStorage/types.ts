import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

export interface StoredTrackInfo {
  itemId: string;
  localPath: string;
  size: number;
  storedAt: number;
  permanent: boolean; // true = user download, false = cache
  /** What the song is, to list and play it offline. Missing on downloads made before it was kept. */
  item?: BaseItemDto;
}

/** A song the user downloaded, or one still on its way. */
export interface KeptSong {
  itemId: string;
  size: number;
  downloading: boolean;
  item?: BaseItemDto;
}

export interface AudioStorageIndex {
  tracks: Record<string, StoredTrackInfo>;
  totalCacheSize: number;
  totalPermanentSize: number;
}

export interface DownloadOptions {
  permanent: boolean;
  container?: string; // File extension/format (e.g., "mp3", "flac", "m4a")
  /** Custom proxy auth headers for a Jellyfin behind an access gateway. */
  headers?: Record<string, string>;
  /** Kept with a permanent download. */
  item?: BaseItemDto;
}

export interface DownloadCompleteEvent {
  itemId: string;
  localPath: string;
  permanent: boolean;
}

export interface DownloadErrorEvent {
  itemId: string;
  error: string;
}

export interface DownloadProgressEvent {
  itemId: string;
  progress: number; // 0-1
}
