import type { Api } from "@jellyfin/sdk";
import { useCallback } from "react";
import {
  downloadTrack,
  getLocalPath,
  isDownloading,
} from "@/providers/AudioStorage";
import type { Settings } from "@/utils/atoms/settings";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { TrackPlayer } from "./trackPlayer";
import type { MusicPlayerCore, MusicPlayerState, SetMusicState } from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  settings: Partial<Settings> | null;
  state: MusicPlayerState;
  setState: SetMusicState;
}

/** What MusicPlaybackEngine calls as the native player moves on. */
export function useEngineCallbacks({
  core,
  api,
  userId,
  settings,
  state,
  setState,
}: Params) {
  const setProgress = useCallback(
    (progress: number) => setState((prev) => ({ ...prev, progress })),
    [setState],
  );
  const setDuration = useCallback(
    (duration: number) => setState((prev) => ({ ...prev, duration })),
    [setState],
  );
  const setIsPlaying = useCallback(
    (isPlaying: boolean) => setState((prev) => ({ ...prev, isPlaying })),
    [setState],
  );

  // By id, not index: the native queue may not hold the same tracks yet.
  const syncFromTrackPlayer = useCallback(async () => {
    if (!TrackPlayer) return;
    const activeTrack = await TrackPlayer.getActiveTrack();
    if (!activeTrack?.id) return;

    const trackIndex = state.queue.findIndex((t) => t.Id === activeTrack.id);
    if (trackIndex >= 0) {
      setState((prev) => ({
        ...prev,
        queueIndex: trackIndex,
        currentTrack: prev.queue[trackIndex],
      }));
    }
  }, [state.queue, setState]);

  // Other repeat modes are the native player's own.
  const onTrackEnd = useCallback(() => {
    if (!TrackPlayer) return;
    if (state.repeatMode === "one") {
      TrackPlayer.seekTo(0);
      TrackPlayer.play();
    }
  }, [state.repeatMode]);

  // Caches the next N tracks, not the current one, which would compete for
  // bandwidth. Direct streams only: a transcode cannot be cached. Best effort.
  const triggerLookahead = useCallback(async () => {
    if (!TrackPlayer) return;
    if (settings?.audioLookaheadEnabled === false) return;
    if (!api || !userId) return;

    try {
      const tpQueue = await TrackPlayer.getQueue();
      const currentIdx = await TrackPlayer.getActiveTrackIndex();
      if (currentIdx === undefined || currentIdx < 0) return;

      const lookaheadCount = settings?.audioLookaheadCount ?? 1;
      const tracksToCache = tpQueue.slice(
        currentIdx + 1,
        currentIdx + 1 + lookaheadCount,
      );

      const generation = core.sessionGeneration.current;

      for (const track of tracksToCache) {
        const itemId = track.id;
        if (!itemId || getLocalPath(itemId) || isDownloading(itemId)) continue;

        const result = await getAudioStreamUrl(api, userId, itemId);
        if (generation !== core.sessionGeneration.current) return;

        if (result?.url && !result.isTranscoding) {
          downloadTrack(itemId, result.url, {
            permanent: false,
            container: result.mediaSource?.Container || undefined,
            headers: getJellyfinHeadersForUrl(result.url, api?.basePath),
          }).catch(() => {});
        }
      }
    } catch {}
  }, [
    api,
    userId,
    settings?.audioLookaheadEnabled,
    settings?.audioLookaheadCount,
    core,
  ]);

  return {
    setProgress,
    setDuration,
    setIsPlaying,
    syncFromTrackPlayer,
    onTrackEnd,
    triggerLookahead,
  };
}
