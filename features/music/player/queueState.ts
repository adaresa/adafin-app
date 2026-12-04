import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  nativeIndexOf,
  nativeInsertIndexFor,
} from "@/features/music/nativeQueue";
import { toTrackNormalizationGains } from "@/features/music/normalization";
import { getLocalPath } from "@/providers/AudioStorage";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { type Track, TrackPlayer } from "./trackPlayer";
import type { MusicPlayerState } from "./types";

export const ticksToSeconds = (ticks?: number | null) =>
  ticks ? Math.floor(ticks / 10000000) : 0;

/** Fisher-Yates, with the current item moved to the front. */
export const shuffleArray = <T>(array: T[], currentIndex: number): T[] => {
  const result = [...array];
  const currentItem = result[currentIndex];

  result.splice(currentIndex, 1);

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  result.unshift(currentItem);

  return result;
};

/** Shuffle on or off for a loaded queue, keeping the current track current. */
export const applyShuffle = (
  prev: MusicPlayerState,
  shuffleEnabled: boolean,
): MusicPlayerState => {
  if (shuffleEnabled) {
    return {
      ...prev,
      shuffleEnabled: true,
      queue: shuffleArray(prev.queue, prev.queueIndex),
      queueIndex: 0,
    };
  }

  const currentTrackId = prev.currentTrack?.Id;
  const newIndex = prev.originalQueue.findIndex((t) => t.Id === currentTrackId);
  return {
    ...prev,
    shuffleEnabled: false,
    queue: prev.originalQueue,
    queueIndex: Math.max(newIndex, 0),
  };
};

/** Offline, only downloaded items play. */
export const filterQueueForOffline = (
  queue: BaseItemDto[],
  startIndex: number,
): { queue: BaseItemDto[]; startIndex: number } => {
  const startItem = queue[startIndex];
  const downloadedOnly = queue.filter((item) => getLocalPath(item.Id) !== null);
  const newStartIndex = downloadedOnly.findIndex((t) => t.Id === startItem?.Id);
  return {
    queue: downloadedOnly,
    startIndex: Math.max(newStartIndex, 0),
  };
};

export const itemToTrack = (
  item: BaseItemDto,
  url: string,
  api: Api,
  preferLocalAudio = true,
): Track => {
  // Physical pixels, fixed: the lock screen and notification pick their own size.
  const artwork =
    getItemImageUrl(api, item, "album", {
      width: 512,
      height: 512,
      pixels: true,
    }) ?? undefined;
  const artworkHeaders = getJellyfinHeadersForUrl(artwork, api.basePath);

  // A download or cached copy (file:// URI) wins over the stream.
  const cachedUrl = preferLocalAudio ? getLocalPath(item.Id) : null;
  const finalUrl = cachedUrl || url;

  if (cachedUrl) {
    console.log(
      `[MusicPlayer] Using cached file for ${item.Name}: ${cachedUrl}`,
    );
  }

  const track: Track = {
    id: item.Id || "",
    url: finalUrl,
    title: item.Name || "Unknown",
    artist: item.Artists?.join(", ") || item.AlbumArtist || "Unknown Artist",
    album: item.Album || undefined,
    artwork:
      artwork && artworkHeaders
        ? { uri: artwork, headers: artworkHeaders }
        : artwork,
    duration: item.RunTimeTicks ? item.RunTimeTicks / 10000000 : undefined,
    // The playback service sets the volume from these when the track becomes
    // active, with no queue to look it up in.
    ...toTrackNormalizationGains(item),
  };

  const streamHeaders = cachedUrl
    ? undefined
    : getJellyfinHeadersForUrl(finalUrl, api.basePath);
  if (streamHeaders) track.headers = streamHeaders;

  return track;
};

/**
 * Adds a track where the app queue has it rather than at the end, for a
 * native queue filled out of order. A track already there is left.
 */
export const addInQueueOrder = async (
  appQueue: BaseItemDto[],
  appIndex: number,
  track: Track,
  isStale: () => boolean,
) => {
  const nativeQueue: Track[] = await TrackPlayer.getQueue();
  if (isStale()) return;
  if (nativeIndexOf(nativeQueue, track.id) >= 0) return;
  await TrackPlayer.add(
    track,
    nativeInsertIndexFor(appQueue, appIndex, nativeQueue),
  );
};

/**
 * Points the state at the track the native player moved to. By id: the queues
 * share indexes only once the native one is fully loaded. When they do line
 * up at `nativeIndex` that row wins, for a track queued twice.
 */
export const withCurrentTrack = (
  prev: MusicPlayerState,
  nativeQueue: Track[],
  nativeIndex: number,
): MusicPlayerState => {
  const trackId: string | undefined = nativeQueue[nativeIndex]?.id;
  if (!trackId) return prev;

  const index =
    prev.queue[nativeIndex]?.Id === trackId
      ? nativeIndex
      : prev.queue.findIndex((t) => t.Id === trackId);
  if (index < 0) return prev;

  const track = prev.queue[index];
  const mediaInfo = track.Id ? prev.trackMediaInfoMap[track.Id] : null;
  return {
    ...prev,
    queueIndex: index,
    currentTrack: track,
    mediaSource: mediaInfo?.mediaSource ?? null,
    isTranscoding: mediaInfo?.isTranscoding ?? false,
  };
};

/** Moves a queue that exists only on screen (restored, nothing loaded natively). */
export const withRestoredTrack = (
  prev: MusicPlayerState,
  index: number,
): MusicPlayerState => {
  const track = prev.queue[index];
  if (!track) return prev;
  return {
    ...prev,
    queueIndex: index,
    currentTrack: track,
    progress: 0,
    duration: ticksToSeconds(track.RunTimeTicks),
    mediaSource: null,
    isTranscoding: false,
  };
};
