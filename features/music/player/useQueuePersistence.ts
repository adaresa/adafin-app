import type { UserDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useRef } from "react";
import { ticksToSeconds } from "./queueState";
import {
  clearPersistedQueue,
  loadProgress,
  loadQueueFromStorage,
  loadQueueOwner,
  saveProgress,
  saveQueueToStorage,
} from "./storage";
import { TrackPlayer } from "./trackPlayer";
import type { MusicEnv } from "./types";
import { defaultState } from "./types";

/** Restores the queue at launch, drops it at an account switch, and saves it. */
export function useQueuePersistence(
  { core, api, state, setState }: MusicEnv,
  user: UserDto | null,
  sessionKey: string | null,
  ensurePlayerReady: () => Promise<void>,
) {
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!api || !user?.Id || initializedRef.current) return;
    initializedRef.current = true;

    const saved = loadQueueFromStorage();
    if (!saved || saved.queue.length === 0) return;
    const currentTrack = saved.queue[saved.queueIndex];

    // Another account's queue (older ones: by the items' ServerId) is dropped.
    const owner = loadQueueOwner();
    const foreignOwner = owner !== null && owner !== sessionKey;
    const foreignItem = saved.queue.some(
      (track) =>
        track.ServerId && user.ServerId && track.ServerId !== user.ServerId,
    );
    if (foreignOwner || foreignItem) {
      clearPersistedQueue();
      return;
    }

    const savedProgress = loadProgress();

    setState((prev) => ({
      ...prev,
      queue: saved.queue,
      originalQueue: saved.queue,
      queueIndex: saved.queueIndex,
      currentTrack,
      progress: savedProgress,
      duration: ticksToSeconds(currentTrack?.RunTimeTicks),
      isPlaying: false,
    }));

    // An Android service that outlived a swipe-away plays on: reattach to it.
    ensurePlayerReady().catch((error) =>
      console.warn("[MusicPlayer] Failed to reattach on restore:", error),
    );
  }, [api, user?.Id, user?.ServerId, sessionKey, ensurePlayerReady, setState]);

  // Another account or a logout drops the queue, with no stop report.
  useEffect(() => {
    const prev = core.sessionKey.current;
    core.sessionKey.current = sessionKey;
    if (prev === null || prev === sessionKey) return;

    core.sessionGeneration.current += 1;
    clearPersistedQueue();
    if (core.playerReady.current) TrackPlayer.reset().catch(() => {});
    // A reattach still in flight ends with a live service: reset behind it.
    else
      core.playerSetup.current?.then(() => TrackPlayer.reset()).catch(() => {});
    setState((prevState) => ({
      ...defaultState,
      repeatMode: prevState.repeatMode,
      shuffleEnabled: prevState.shuffleEnabled,
    }));
  }, [sessionKey, core, setState]);

  // The teardown above lands a render later, so this still sees the old queue
  // once: only a queue of the signed-in server is written.
  useEffect(() => {
    if (!sessionKey || state.queue.length === 0) return;
    const first = state.queue[0];
    if (first?.ServerId && user?.ServerId && first.ServerId !== user.ServerId)
      return;
    saveQueueToStorage(state.queue, state.queueIndex, sessionKey);
  }, [state.queue, state.queueIndex, sessionKey, user?.ServerId]);

  useEffect(() => {
    if (state.progress > 0 && state.currentTrack) {
      saveProgress(state.progress);
    }
  }, [state.progress, state.currentTrack]);
}
