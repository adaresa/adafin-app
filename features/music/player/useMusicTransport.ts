import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  ItemSortBy,
} from "@jellyfin/sdk/lib/generated-client/models";
import { type MutableRefObject, useCallback } from "react";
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
import {
  defaultState,
  type MusicPlayerCore,
  type MusicPlayerState,
  type SetMusicState,
} from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  preferLocalAudio: boolean | undefined;
  isOffline: boolean;
  state: MusicPlayerState;
  setState: SetMusicState;
  playerReadyForControl: () => Promise<boolean>;
  reportPlaybackStart: (
    track: BaseItemDto,
    sessionId: string | null,
    positionSeconds?: number,
  ) => Promise<void>;
  reportCurrentStopped: (endsSession?: boolean) => void;
  loadAndPlayQueue: (queue: BaseItemDto[], startIndex: number) => Promise<void>;
  loadRemainingTracksInBackground: (
    queue: BaseItemDto[],
    startIndex: number,
    preferLocal: boolean,
  ) => Promise<void>;
  castReady: boolean;
  castTapped: (
    queue: BaseItemDto[],
    startIndex: number,
    startSeconds?: number,
    handOff?: boolean,
  ) => void;
  phoneResumesRef: MutableRefObject<number>;
  resumeSequenceRef: MutableRefObject<number>;
}

/** Starting, pausing, skipping, seeking and stopping on the phone. */
export function useMusicTransport({
  core,
  api,
  userId,
  preferLocalAudio,
  isOffline,
  state,
  setState,
  playerReadyForControl,
  reportPlaybackStart,
  reportCurrentStopped,
  loadAndPlayQueue,
  loadRemainingTracksInBackground,
  castReady,
  castTapped,
  phoneResumesRef,
  resumeSequenceRef,
}: Params) {
  const playTrack = useCallback(
    (track: BaseItemDto, queue?: BaseItemDto[]) => {
      reportCurrentStopped(true);
      const newQueue = queue || [track];
      const queueIndex = newQueue.findIndex((t) => t.Id === track.Id);
      // Ready, not just connected: iOS reads connected before the session has
      // a client. The phone plays meanwhile, and the move takes it over later.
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
    // A ready session takes the paused queue from where it paused (as on
    // Spotify), and the phone stays silent. A pick, as a tap is.
    if (castReady && state.queue.length > 0) {
      // The index first: a queue can hold the same track twice.
      const index =
        state.queue[state.queueIndex]?.Id === state.currentTrack?.Id
          ? state.queueIndex
          : state.queue.findIndex((t) => t.Id === state.currentTrack?.Id);
      // A phone resume still on its way stops at its next check.
      resumeSequenceRef.current += 1;
      castTapped(state.queue, Math.max(index, 0), core.progress.current, true);
      return;
    }
    if (!TrackPlayer) return;
    const generation = core.sessionGeneration.current;
    const startSequence = core.startSequence.current;
    const resumeSequence = resumeSequenceRef.current;
    // A newer start supersedes this too and keeps the player: only a switch resets it.
    const isSwitched = () => generation !== core.sessionGeneration.current;
    const isCastTaken = () => resumeSequence !== resumeSequenceRef.current;
    const isStale = () =>
      isSwitched() ||
      isCastTaken() ||
      startSequence !== core.startSequence.current;
    if (!(await playerReadyForControl()) || isStale()) return;
    if (!state.streamUrl && state.currentTrack && api && userId) {
      // Nothing loaded yet (a queue restored after a restart).
      const result = await getAudioStreamUrl(
        api,
        userId,
        state.currentTrack.Id!,
      );
      if (!result || isStale()) return;

      // An Android service that outlived a swipe-away may still hold a track
      // of the restored queue: play that rather than reset its stream. Its url
      // fills streamUrl, which marks playback live for remote commands.
      const activeTrack = await TrackPlayer.getActiveTrack();
      if (isStale()) return;
      const liveIndex = activeTrack?.id
        ? state.queue.findIndex((t) => t.Id === activeTrack.id)
        : -1;
      if (liveIndex >= 0) {
        await TrackPlayer.play();
        // The service may have played on after the app went.
        const { position } = await TrackPlayer.getProgress();
        if (isStale()) {
          if (isCastTaken()) await TrackPlayer.pause().catch(() => {});
          return;
        }
        // The server heard of no play of this queue since the restart.
        void reportPlaybackStart(
          state.queue[liveIndex],
          activeTrack?.id === state.currentTrack?.Id
            ? result.sessionId
            : state.playSessionId,
          position,
        );
        setState((prev) => {
          // prev.queue: a shuffle during the waits may have reordered it.
          const index = activeTrack?.id
            ? prev.queue.findIndex((t) => t.Id === activeTrack.id)
            : -1;
          if (index < 0) return prev;
          const base =
            index === prev.queueIndex ? prev : withRestoredTrack(prev, index);
          return {
            ...base,
            streamUrl: activeTrack?.url ?? null,
            // The PlaybackInfo above opened a session for the track on screen.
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
      // The native queue is dropped: a background load still adding to it stops.
      core.queueGeneration.current += 1;
      await TrackPlayer.reset();
      if (isStale()) return;
      setMusicNormalizationTrack(track);
      await TrackPlayer.add(track);
      // The ref: a seek during the waits moved the position.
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
      // The native queue holds this one track: load the rest behind it, or
      // next, previous and the track's end find nothing.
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

  // Counted until it lands, so the move to the receiver judges the queue once
  // it plays.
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

    // A restored queue is only on screen until playback resumes: it is walked
    // without the player, and must be while setup runs or failed. A service
    // that kept its tracks answers getQueue and takes the native path.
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
      // The native side rejects a skip into an empty queue.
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
      // The last track the native queue holds: while loading it is shorter
      // than the one on screen, and rejects an index past its end.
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
      // A restored queue has nothing loaded: only state moves (resume seeks
      // there when it loads), even while setup runs or failed. Once a track
      // is loaded the native side says so; streamUrl stays null after a
      // reattach or a jumpToIndex load.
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
    // Starts and edits waiting behind a wait check it, or one behind the setup
    // would play after its queue is gone.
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
