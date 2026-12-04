import { useCallback, useEffect, useState } from "react";
import { DEFAULT_MUSIC_NORMALIZATION_MODE } from "@/constants/Music";
import { initAudioStorage, setMaxCacheSizeMB } from "@/providers/AudioStorage";
import { setMusicNormalizationMode } from "@/services/MusicNormalization";
import type { Settings } from "@/utils/atoms/settings";
import { Capability, TPRepeatMode, TrackPlayer } from "./trackPlayer";
import type { MusicPlayerCore, RepeatMode } from "./types";

/**
 * Sets up TrackPlayer and AudioStorage on first need, not at launch: on
 * Android that binds `MusicService` and builds two ExoPlayers on the main
 * thread. A failed setup clears the memo so the next caller retries.
 */
export function usePlayerSetup(core: MusicPlayerCore) {
  const [isPlayerReady, setIsPlayerReady] = useState(false);

  const ensurePlayerReady = useCallback((): Promise<void> => {
    if (!TrackPlayer) return Promise.resolve();
    if (core.playerSetup.current) return core.playerSetup.current;

    const setup = (async () => {
      await initAudioStorage();

      try {
        await TrackPlayer.setupPlayer({
          minBuffer: 120,
          maxBuffer: 240,
          playBuffer: 5,
          backBuffer: 30,
        });
      } catch (error) {
        // Both mean the player exists: a JS reload with the native module
        // alive, or an Android relaunch that finds `MusicService` running
        // (only a surviving `MusicModule` gets this code, a new one resolves).
        if (
          (error as { code?: string } | null)?.code !==
          "player_already_initialized"
        ) {
          throw error;
        }
      }
      await TrackPlayer.updateOptions({
        capabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
          Capability.Stop,
        ],
        compactCapabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
        ],
      });
      core.playerReady.current = true;
      setIsPlayerReady(true);
    })().catch((error) => {
      core.playerSetup.current = null;
      throw error;
    });
    core.playerSetup.current = setup;
    return setup;
  }, [core]);

  const playerReadyForControl = useCallback(
    () =>
      ensurePlayerReady().then(
        () => true,
        () => false,
      ),
    [ensurePlayerReady],
  );

  return { isPlayerReady, ensurePlayerReady, playerReadyForControl };
}

/** Keeps the native side and the playback service in step with settings and repeat. */
export function usePlayerSettingsSync(
  settings: Partial<Settings> | null,
  repeatMode: RepeatMode,
  isPlayerReady: boolean,
) {
  useEffect(() => {
    if (settings?.audioMaxCacheSizeMB) {
      setMaxCacheSizeMB(settings.audioMaxCacheSizeMB);
    }
  }, [settings?.audioMaxCacheSizeMB]);

  // The playback service sets the volume and outlives the provider.
  const normalizationMode =
    settings?.musicNormalizationMode ?? DEFAULT_MUSIC_NORMALIZATION_MODE;
  useEffect(() => {
    setMusicNormalizationMode(normalizationMode);
  }, [normalizationMode]);

  useEffect(() => {
    if (!TrackPlayer || !isPlayerReady) return;
    const native =
      repeatMode === "one"
        ? TPRepeatMode?.Track
        : repeatMode === "all"
          ? TPRepeatMode?.Queue
          : TPRepeatMode?.Off;
    TrackPlayer.setRepeatMode(native);
  }, [repeatMode, isPlayerReady]);
}
