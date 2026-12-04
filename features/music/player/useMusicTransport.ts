import type {
  BaseItemDto,
  ItemSortBy,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { setMusicNormalizationTrack } from "@/services/MusicNormalization";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { writeErrorLog } from "@/utils/log";
import {
  filterQueueForOffline,
  itemToTrack,
  shuffleArray,
  withCurrentTrack,
  withRestoredTrack,
} from "./queueState";
import { clearPersistedQueue, saveProgress } from "./storage";
import { type Progress, type Track, TrackPlayer } from "./trackPlayer";
import type { MusicEnv } from "./types";
import { defaultState } from "./types";
import type { Receiver } from "./useMusicReceiver";
import type { Reports } from "./useMusicReports";
import type { Loader } from "./useQueueLoader";

/** Starting, pausing, skipping, seeking and stopping on the phone. */
export function useMusicTransport(
  env: MusicEnv,
  playerReadyForControl: () => Promise<boolean>,
  reports: Reports,
  loader: Loader,
  receiver: Receiver,
) {
  const { core, api, userId, preferLocalAudio, isOffline, state, setState } =
    env;
  const { reportPlaybackStart, reportCurrentStopped } = reports;
  const { loadAndPlayQueue, loadRemainingTracksInBackground } = loader;
  const { castReady, castTapped, phoneResumesRef, resumeSequenceRef } =
    receiver;
  const playTrack = useCallback(
    (track: BaseItemDto, queue?: BaseItemDto[]) => {
      reportCurrentStopped(true);
      const newQueue = queue || [track];
      const queueIndex = newQueue.findIndex((t) => t.Id === track.Id);
      // Ready, not connected: iOS reads connected before the session has a client.
      if (castReady) {
        castTapped(newQueue, Math.max(queueIndex, 0));
        return;
      }
      loadAndPlayQueue(newQueue, Math.max(queueIndex, 0));
    },
    [reportCurrentStopped, loadAndPlayQueue, castReady, castTapped],
  );

  const playQueue = useCallback(
    (queue: BaseItemDto[], startIndex = 0) => {
      if (queue.length === 0) return;
      reportCurrentStopped(true);

      let finalQueue = queue;
      let finalIndex = startIndex;

      if (isOffline) {
        const filtered = filterQueueForOffline(queue, startIndex);
        finalQueue = filtered.queue;
        finalIndex = filtered.startIndex;

        if (finalQueue.length === 0) {
          console.warn(
            "[MusicPlayer] No downloaded tracks available for offline playback",
          );
          return;
        }
      }

      if (state.shuffleEnabled) {
        finalQueue = shuffleArray(finalQueue, finalIndex);
        finalIndex = 0;
      }

      if (castReady) {
        castTapped(finalQueue, finalIndex);
        return;
      }
      loadAndPlayQueue(finalQueue, finalIndex);
    },
    [
      state.shuffleEnabled,
      reportCurrentStopped,
      loadAndPlayQueue,
      isOffline,
      castReady,
      castTapped,
    ],
  );

  // A failure leaves the tap doing nothing at all, hence the log.
  const playChildren = useCallback(
    async (
      parentId: string,
      sortBy: ItemSortBy,
      startIndex: number,
      failure: string,
    ) => {
      if (!api || !userId) return;
      try {
        const { getLibraryApi } = await import("@jellyfin/sdk/lib/utils/api");
        const response = await getLibraryApi(api).getItems({
          userId,
          parentId,
          sortBy: [sortBy],
          sortOrder: ["Ascending"],
        });
        const tracks = response.data.Items || [];
        if (tracks.length > 0) playQueue(tracks, startIndex);
      } catch (error) {
        writeErrorLog(failure, error);
      }
    },
    [api, userId, playQueue],
  );
  const playAlbum = useCallback(
    (albumId: string, startIndex = 0) =>
      playChildren(
        albumId,
        "IndexNumber",
        startIndex,
        "Fetching album tracks for playback failed",
      ),
    [playChildren],
  );
  const playPlaylist = useCallback(
    (playlistId: string, startIndex = 0) =>
      playChildren(
        playlistId,
        "SortName",
        startIndex,
        "Fetching playlist tracks for playback failed",
      ),
    [playChildren],
  );

  const pause = useCallback(async () => {
    if (!TrackPlayer || !(await playerReadyForControl())) return;
    await TrackPlayer.pause();
    setState((prev) => ({ ...prev, isPlaying: false }));
  }, [playerReadyForControl, setState]);

  const resumeQueue = useCallback(async () => {
    // A ready session takes the paused queue from where it paused.
    if (castReady && state.queue.length > 0) {
      // The index first: a queue can hold the same track twice.
      const index =
        state.queue[state.queueIndex]?.Id === state.currentTrack?.Id
          ? state.queueIndex
          : state.queue.findIndex((t) => t.Id === state.currentTrack?.Id);
      resumeSequenceRef.current += 1;
      castTapped(state.queue, Math.max(index, 0), core.progress.current, true);
      return;
    }
    if (!TrackPlayer) return;
    const generation = core.sessionGeneration.current;
    const startSequence = core.startSequence.current;
    const resumeSequence = resumeSequenceRef.current;
    const isSwitched = () => generation !== core.sessionGeneration.current;
    const isCastTaken = () => resumeSequence !== resumeSequenceRef.current;
    const isStale = () =>
      isSwitched() ||
      isCastTaken() ||
      startSequence !== core.startSequence.current;
    if (!(await playerReadyForControl()) || isStale()) return;
    if (!state.streamUrl && state.currentTrack && api && userId) {
      // A restored queue: nothing loaded yet.
      const result = await getAudioStreamUrl(
        api,
        userId,
        state.currentTrack.Id!,
      );
      if (!result || isStale()) return;

      // An Android service that outlived a swipe-away may still hold one of its tracks.
      const activeTrack = await TrackPlayer.getActiveTrack();
      if (isStale()) return;
      const liveIndex = activeTrack?.id
        ? state.queue.findIndex((t) => t.Id === activeTrack.id)
        : -1;
      if (liveIndex >= 0) {
        await TrackPlayer.play();
        const { position } = await TrackPlayer.getProgress();
        if (isStale()) {
          if (isCastTaken()) await TrackPlayer.pause().catch(() => {});
          return;
        }
        void reportPlaybackStart(
          state.queue[liveIndex],
          activeTrack?.id === state.currentTrack?.Id
            ? result.sessionId
            : state.playSessionId,
          position,
        );
        setState((prev) => {
          const index = activeTrack?.id
            ? prev.queue.findIndex((t) => t.Id === activeTrack.id)
            : -1;
          if (index < 0) return prev;
          const base =
            index === prev.queueIndex ? prev : withRestoredTrack(prev, index);
          return {
            ...base,
            streamUrl: activeTrack?.url ?? null,
            playSessionId:
              activeTrack?.id === state.currentTrack?.Id
                ? result.sessionId
                : prev.playSessionId,
            isPlaying: true,
          };
        });
        return;
      }

      const preferLocal = preferLocalAudio ?? true;
      const track = itemToTrack(
        state.currentTrack,
        result.url,
        api,
        preferLocal,
      );
      core.loadedOutOfOrder.current = false;
      core.queueGeneration.current += 1;
      await TrackPlayer.reset();
      if (isStale()) return;
      setMusicNormalizationTrack(track);
      await TrackPlayer.add(track);
      // The ref: a seek during the waits moved it.
      await TrackPlayer.seekTo(core.progress.current);
      if (isCastTaken()) return;
      await TrackPlayer.play();
      if (isStale()) {
        if (isSwitched()) await TrackPlayer.reset().catch(() => {});
        else if (isCastTaken()) await TrackPlayer.pause().catch(() => {});
        return;
      }
      setState((prev) => ({
        ...prev,
        streamUrl: result.url,
        playSessionId: result.sessionId,
        isPlaying: true,
      }));
      void reportPlaybackStart(
        state.currentTrack,
        result.sessionId,
        core.progress.current,
      );
      if (state.queue.length > 1) {
        loadRemainingTracksInBackground(
          state.queue,
          state.queueIndex,
          preferLocal,
        );
      }
    } else {
      await TrackPlayer.play();
      if (isCastTaken()) {
        await TrackPlayer.pause().catch(() => {});
        return;
      }
      setState((prev) => ({ ...prev, isPlaying: true }));
    }
  }, [
    api,
    userId,
    state.streamUrl,
    state.currentTrack,
    state.queue,
    state.queueIndex,
    state.playSessionId,
    preferLocalAudio,
    playerReadyForControl,
    loadRemainingTracksInBackground,
    reportPlaybackStart,
    castReady,
    castTapped,
    core,
    setState,
    resumeSequenceRef,
  ]);

  // Counted while in flight: the move to the receiver waits for it.
  const resume = useCallback(async () => {
    phoneResumesRef.current += 1;
    try {
      await resumeQueue();
    } finally {
      phoneResumesRef.current -= 1;
    }
  }, [resumeQueue, phoneResumesRef]);

  const togglePlayPause = useCallback(async () => {
    if (state.isPlaying) {
      await pause();
    } else {
      await resume();
    }
  }, [state.isPlaying, pause, resume]);

  const next = useCallback(async () => {
    if (!TrackPlayer) return;

    // A restored queue is walked without the player, unless a service kept its tracks.
    const restoredOnly =
      !state.isLoading && !state.streamUrl && state.queue.length > 0;
    const advanceRestored = () => {
      let nextIndex = state.queueIndex + 1;
      if (nextIndex >= state.queue.length) {
        if (state.repeatMode !== "all") return;
        nextIndex = 0;
      }
      // The save effect skips a zero, or the old position survives onto this track.
      saveProgress(0);
      setState((prev) => withRestoredTrack(prev, nextIndex));
    };

    let nativeQueue: Track[];
    if (restoredOnly) {
      const ready = core.playerReady.current || (await playerReadyForControl());
      nativeQueue = ready ? await TrackPlayer.getQueue() : [];
      if (nativeQueue.length === 0) {
        advanceRestored();
        return;
      }
    } else {
      if (!(await playerReadyForControl())) return;
      nativeQueue = await TrackPlayer.getQueue();
    }

    const currentIndex = await TrackPlayer.getActiveTrackIndex();
    const queueLength = nativeQueue.length;

    if (currentIndex !== undefined && currentIndex < queueLength - 1) {
      reportCurrentStopped();
      await TrackPlayer.skipToNext();
      setState((prev) => withCurrentTrack(prev, nativeQueue, currentIndex + 1));
    } else if (state.repeatMode === "all" && queueLength > 0) {
      reportCurrentStopped();
      await TrackPlayer.skip(0);
      setState((prev) => withCurrentTrack(prev, nativeQueue, 0));
    }
  }, [
    state.repeatMode,
    state.queue,
    state.queueIndex,
    state.isLoading,
    state.streamUrl,
    reportCurrentStopped,
    playerReadyForControl,
    core,
    setState,
  ]);

  const previous = useCallback(async () => {
    if (!TrackPlayer || !(await playerReadyForControl())) return;
    const position = await TrackPlayer.getProgress().then(
      (p: Progress) => p.position,
    );

    if (position > 3) {
      await TrackPlayer.seekTo(0);
      setState((prev) => ({ ...prev, progress: 0 }));
      return;
    }

    const currentIndex = await TrackPlayer.getActiveTrackIndex();
    const nativeQueue: Track[] = await TrackPlayer.getQueue();

    if (currentIndex !== undefined && currentIndex > 0) {
      reportCurrentStopped();
      await TrackPlayer.skipToPrevious();
      setState((prev) => withCurrentTrack(prev, nativeQueue, currentIndex - 1));
    } else if (state.repeatMode === "all") {
      // The native queue's last: while loading it is shorter than the app's.
      const lastIndex = nativeQueue.length - 1;
      if (lastIndex < 0) return;
      reportCurrentStopped();
      await TrackPlayer.skip(lastIndex);
      setState((prev) => withCurrentTrack(prev, nativeQueue, lastIndex));
    }
  }, [state.repeatMode, reportCurrentStopped, playerReadyForControl, setState]);

  const seek = useCallback(
    async (position: number) => {
      if (!TrackPlayer) return;
      // A restored queue: only state moves, unless the native side has a track
      // (streamUrl stays null after a reattach or a jump load).
      if (!state.streamUrl && state.currentTrack) {
        // Written before the wait, and directly: the save effect skips a zero.
        saveProgress(position);
        setState((prev) => ({ ...prev, progress: position }));
        const ready =
          core.playerReady.current || (await playerReadyForControl());
        if (!ready || (await TrackPlayer.getActiveTrackIndex()) === undefined) {
          return;
        }
      } else if (!(await playerReadyForControl())) return;
      await TrackPlayer.seekTo(position);
      setState((prev) => ({ ...prev, progress: position }));
    },
    [
      playerReadyForControl,
      state.streamUrl,
      state.currentTrack,
      core,
      setState,
    ],
  );

  const stop = useCallback(async () => {
    if (!TrackPlayer) return;
    core.sessionGeneration.current += 1;
    reportCurrentStopped(true);

    core.queueGeneration.current += 1;
    try {
      if (core.playerReady.current) await TrackPlayer.reset();
      // A reattach still in flight ends with a live service: reset behind it.
      else
        core.playerSetup.current
          ?.then(() => TrackPlayer.reset())
          .catch(() => {});
    } finally {
      // Even after a failed reset, no queue may restore at next launch.
      clearPersistedQueue();
    }

    setState({
      ...defaultState,
      trackMediaInfoMap: {},
      repeatMode: state.repeatMode,
      shuffleEnabled: state.shuffleEnabled,
    });
  }, [
    state.repeatMode,
    state.shuffleEnabled,
    reportCurrentStopped,
    core,
    setState,
  ]);

  return {
    playTrack,
    playQueue,
    playAlbum,
    playPlaylist,
    pause,
    resume,
    togglePlayPause,
    next,
    previous,
    seek,
    stop,
  };
}
