import { useCallback, useEffect } from "react";
import type { useWebSocketContext } from "@/providers/WebSocketProvider";
import { parsePlaybackModeCommand } from "@/utils/jellyfin/playbackModes";
import { storage } from "@/utils/mmkv";
import { isVideoSessionOpen } from "@/utils/videoSession";
import { applyShuffle } from "./queueState";
import { STORAGE_KEYS } from "./storage";
import type { MusicPlayerCore, RepeatMode, SetMusicState } from "./types";

type Subscribe = ReturnType<typeof useWebSocketContext>["subscribe"];

/** Repeat and shuffle, from the app or a remote control. Both are remembered. */
export function useMusicModes(
  core: MusicPlayerCore,
  setState: SetMusicState,
  subscribe: Subscribe,
) {
  const setRepeatMode = useCallback(
    (mode: RepeatMode) => {
      storage.set(STORAGE_KEYS.REPEAT_MODE, mode);
      setState((prev) => ({ ...prev, repeatMode: mode }));
    },
    [setState],
  );

  const setShuffle = useCallback(
    (enabled: (current: boolean) => boolean) =>
      setState((prev) => {
        const next = enabled(prev.shuffleEnabled);
        if (next === prev.shuffleEnabled) return prev;
        storage.set(STORAGE_KEYS.SHUFFLE_ENABLED, next);
        return applyShuffle(prev, next);
      }),
    [setState],
  );
  const toggleShuffle = useCallback(
    () => setShuffle((current) => !current),
    [setShuffle],
  );

  // A remote names the mode it wants, so repeating the current one changes
  // nothing (no reshuffle). The session is app-wide: without a live track of
  // its own, or while a video is on screen, the music player leaves the
  // command alone, or its modes would replace the video's on the server.
  useEffect(
    () =>
      subscribe("GeneralCommand", (data) => {
        const change = parsePlaybackModeCommand(data);
        if (!change || !core.hasLiveTrack.current || isVideoSessionOpen()) {
          return;
        }
        if ("repeatMode" in change) {
          setRepeatMode(change.repeatMode);
          return;
        }
        setShuffle(() => change.shuffleEnabled);
      }),
    [subscribe, setRepeatMode, setShuffle, core],
  );

  return { setRepeatMode, toggleShuffle };
}
