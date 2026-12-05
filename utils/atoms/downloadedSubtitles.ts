/**
 * Metadata for OpenSubtitles downloads (TV only). The files live in
 * Paths.cache/streamyfin-subtitles/ as {itemId}_{filename}; MMKV keeps the
 * metadata so they survive restarts until the cache is cleared.
 */

import { storage } from "../mmkv";

const DOWNLOADED_SUBTITLES_KEY = "downloadedSubtitles.json";

export interface DownloadedSubtitle {
  id: string;
  itemId: string;
  filePath: string;
  name: string;
  language: string;
  format: string;
  source: "opensubtitles";
  downloadedAt: number;
}

interface DownloadedSubtitlesStorage {
  byItemId: Record<string, DownloadedSubtitle[]>;
}

function loadStorage(): DownloadedSubtitlesStorage {
  try {
    const data = storage.getString(DOWNLOADED_SUBTITLES_KEY);
    if (data) {
      return JSON.parse(data) as DownloadedSubtitlesStorage;
    }
  } catch {
    // Corrupt data reads as empty.
  }
  return { byItemId: {} };
}

function saveStorage(data: DownloadedSubtitlesStorage): void {
  try {
    storage.set(DOWNLOADED_SUBTITLES_KEY, JSON.stringify(data));
  } catch (error) {
    console.error("Failed to save downloaded subtitles:", error);
  }
}

export function getSubtitlesForItem(itemId: string): DownloadedSubtitle[] {
  const data = loadStorage();
  return data.byItemId[itemId] ?? [];
}

export function addDownloadedSubtitle(subtitle: DownloadedSubtitle): void {
  const data = loadStorage();

  if (!data.byItemId[subtitle.itemId]) {
    data.byItemId[subtitle.itemId] = [];
  }

  const existingIndex = data.byItemId[subtitle.itemId].findIndex(
    (s) => s.id === subtitle.id,
  );

  if (existingIndex !== -1) {
    data.byItemId[subtitle.itemId][existingIndex] = subtitle;
  } else {
    data.byItemId[subtitle.itemId].push(subtitle);
  }

  saveStorage(data);
}
