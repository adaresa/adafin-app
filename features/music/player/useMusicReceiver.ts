import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useEffect, useRef, useState } from "react";
import { RECEIVER_MAX_QUEUE_ITEMS } from "@/constants/Cast";
import { queueWindow } from "@/features/casting/jellyfinReceiver";
import type { useMusicCast } from "@/features/music/useMusicCast";
import {
  type MusicCastRemoteView,
  useMusicCastRemote,
} from "@/features/music/useMusicCastRemote";
import { CastState, useRemoteTarget } from "@/modules/mpv-player/src/cast";
import { writeErrorLog } from "@/utils/log";
import { TrackPlayer } from "./trackPlayer";
import type { MusicEnv, RepeatMode } from "./types";
import type { Reports } from "./useMusicReports";

/** Moves the queue between the phone and a Cast receiver, one place playing at a time. */
export function useMusicReceiver(
  { core, api, userId, isOffline, state, setState }: MusicEnv,
  sessionKey: string | null,
  { castQueue, castState, client: castClient }: ReturnType<typeof useMusicCast>,
  reportPlaybackStopped: Reports["reportPlaybackStopped"],
) {
  // Offline, the downloaded tracks stay on the phone: the receiver streams.
  const castConnected = castState === CastState.CONNECTED && !isOffline;

  // The session's end brings the queue back paused, as a restored queue.
  const handBackFromReceiver = useCallback(
    (view: MusicCastRemoteView) => {
      core.queueGeneration.current += 1;
      if (core.playerReady.current) {
        TrackPlayer?.reset().catch((error: unknown) =>
          writeErrorLog("Resetting the player after a cast ended", error),
        );
      } else {
        // A reattach still in flight ends with a live service: reset behind it.
        core.playerSetup.current
          ?.then(() => TrackPlayer.reset())
          .catch(() => {});
      }
      setState((prev) => ({
        ...prev,
        queue: view.queue,
        originalQueue: view.queue,
        queueIndex: view.queueIndex,
        currentTrack: view.currentTrack,
        isPlaying: false,
        isLoading: false,
        loadingTrackId: null,
        progress: view.progress,
        duration: view.duration,
        streamUrl: null,
        playSessionId: null,
        mediaSource: null,
        isTranscoding: false,
      }));
    },
    [core, setState],
  );

  // Only the Cast session's end hands the queue back. A connected or
  // reconnecting Cast target holds it through iOS's background suspension.
  const remoteTarget = useRemoteTarget();
  const sessionHeld =
    castState === CastState.CONNECTED ||
    (remoteTarget.state === "connected" &&
      remoteTarget.target?.kind === "cast") ||
    (remoteTarget.state === "connecting" && remoteTarget.reconnecting);
  const remote = useMusicCastRemote({
    api,
    userId,
    ownerKey: sessionKey,
    connected: sessionHeld,
    onHandBack: handBackFromReceiver,
  });
  const { begin: beginOnReceiver, end: endOnReceiver } = remote;

  // Once: a later stop finds no session to report.
  const endPhoneSessionForReceiver = useCallback(() => {
    const open = core.phoneSessionOpen.current;
    core.phoneSessionOpen.current = false;
    const sessionId = state.playSessionId;
    if (!state.currentTrack || (!sessionId && !open)) return;
    reportPlaybackStopped(
      state.currentTrack,
      core.progress.current * 10000000,
      sessionId,
    );
    if (!sessionId) return;
    setState((prev) =>
      prev.playSessionId === sessionId
        ? { ...prev, playSessionId: null }
        : prev,
    );
  }, [
    state.currentTrack,
    state.playSessionId,
    reportPlaybackStopped,
    core,
    setState,
  ]);

  // A hand-off ends the phone's session only once the receiver took the queue.
  const castOnReceiver = useCallback(
    async (
      queue: BaseItemDto[],
      startIndex: number,
      startSeconds = 0,
      handOff = false,
    ) => {
      // Read before the pause: the account can switch while the phone stops.
      const generation = core.sessionGeneration.current;
      const isStale = () => generation !== core.sessionGeneration.current;
      if (TrackPlayer && state.isPlaying) {
        await TrackPlayer.pause();
        setState((prev) => ({ ...prev, isPlaying: false }));
      }
      if (isStale()) return;
      const part = queueWindow(queue, startIndex, RECEIVER_MAX_QUEUE_ITEMS);
      const sent = beginOnReceiver(part.items, part.startIndex);
      const started = await castQueue({
        queue: part.items,
        startIndex: part.startIndex,
        startPositionTicks: Math.round(startSeconds * 10000000),
        isStale,
      });
      if (!started) endOnReceiver(sent);
      else if (handOff) endPhoneSessionForReceiver();
    },
    [
      castQueue,
      state.isPlaying,
      beginOnReceiver,
      endOnReceiver,
      endPhoneSessionForReceiver,
      core,
      setState,
    ],
  );

  // Connecting while the phone plays moves the queue; a paused one stays.
  const castReady = castConnected && !!castClient;
  const wasCastReady = useRef(castReady);
  const phoneResumesRef = useRef(0);
  const resumeSequenceRef = useRef(0);
  // Bumped as the last resume in flight ends: the move below waited for it.
  const [resumesSettled, setResumesSettled] = useState(0);
  const whilePhoneResumes = useCallback(async (resume: () => Promise<void>) => {
    phoneResumesRef.current += 1;
    try {
      await resume();
    } finally {
      phoneResumesRef.current -= 1;
      if (phoneResumesRef.current === 0) setResumesSettled((n) => n + 1);
    }
  }, []);
  useEffect(() => {
    if (!castReady) {
      wasCastReady.current = false;
      return;
    }
    if (wasCastReady.current || state.isLoading || phoneResumesRef.current > 0)
      return;
    wasCastReady.current = true;
    if (!state.isPlaying || state.queue.length === 0) return;
    const index = state.queue.findIndex((t) => t.Id === state.currentTrack?.Id);
    void castOnReceiver(state.queue, Math.max(index, 0), 0, true);
  }, [
    castReady,
    castOnReceiver,
    state.isLoading,
    state.isPlaying,
    state.queue,
    state.currentTrack,
    resumesSettled,
  ]);

  // The pick that counts: spends the move above, stops a phone start in flight.
  const castTapped = useCallback(
    (
      queue: BaseItemDto[],
      startIndex: number,
      startSeconds = 0,
      handOff = false,
    ) => {
      wasCastReady.current = true;
      if (core.phoneStart.current === core.startSequence.current) {
        core.startSequence.current += 1;
        setState((prev) => ({
          ...prev,
          isLoading: false,
          loadingTrackId: null,
        }));
      }
      void castOnReceiver(queue, startIndex, startSeconds, handOff);
    },
    [castOnReceiver, core, setState],
  );

  return {
    remote,
    castReady,
    castOnReceiver,
    castTapped,
    whilePhoneResumes,
    resumeSequenceRef,
  };
}

type Remote = ReturnType<typeof useMusicCastRemote>;

interface ControlsParams {
  remote: Remote;
  repeatMode: RepeatMode;
  castOnReceiver: (queue: BaseItemDto[], startIndex: number) => Promise<void>;
  stop: () => Promise<void>;
  setRepeatMode: (mode: RepeatMode) => void;
}

/** The transport while the receiver has the queue. Queue edits stay on the phone. */
export function useReceiverControls({
  remote,
  repeatMode,
  castOnReceiver,
  stop,
  setRepeatMode,
}: ControlsParams) {
  const remoteView = remote.view;
  const remotePlaying = remoteView?.isPlaying ?? false;
  const remoteQueue = remoteView?.queue;
  const remoteIndex = remoteView?.queueIndex;
  const {
    stopped: stoppedOnReceiver,
    pause: pauseRemote,
    resume: resumeOnReceiver,
    stop: stopOnReceiver,
    setRepeat: setRepeatOnReceiver,
    enqueue: enqueueOnReceiver,
  } = remote;

  // A receiver that stopped has nothing to resume: send the queue again.
  const resumeRemote = useCallback(async () => {
    if (stoppedOnReceiver && remoteQueue && remoteIndex !== undefined) {
      void castOnReceiver(remoteQueue, remoteIndex);
      return;
    }
    await resumeOnReceiver();
  }, [
    stoppedOnReceiver,
    remoteQueue,
    remoteIndex,
    castOnReceiver,
    resumeOnReceiver,
  ]);
  const togglePlayPauseRemote = useCallback(
    () => (remotePlaying ? pauseRemote() : resumeRemote()),
    [remotePlaying, pauseRemote, resumeRemote],
  );
  const stopRemote = useCallback(async () => {
    await stopOnReceiver();
    await stop();
  }, [stopOnReceiver, stop]);
  // Shown once the receiver confirmed it.
  const setRepeatModeRemote = useCallback(
    async (mode: RepeatMode) => {
      if (await setRepeatOnReceiver(mode)) setRepeatMode(mode);
    },
    [setRepeatMode, setRepeatOnReceiver],
  );
  // The receiver keeps its repeat mode across casts: tell it the phone's.
  const reportedQueueId = remote.reportedQueueId;
  const repeatModeRef = useRef(repeatMode);
  repeatModeRef.current = repeatMode;
  const setRepeatOnReceiverRef = useRef(setRepeatOnReceiver);
  setRepeatOnReceiverRef.current = setRepeatOnReceiver;
  useEffect(() => {
    if (reportedQueueId === null) return;
    void setRepeatOnReceiverRef.current(repeatModeRef.current);
  }, [reportedQueueId]);
  const playNextRemote = useCallback(
    (tracks: BaseItemDto | BaseItemDto[]) =>
      enqueueOnReceiver("PlayNext", Array.isArray(tracks) ? tracks : [tracks]),
    [enqueueOnReceiver],
  );
  const addToQueueRemote = useCallback(
    (tracks: BaseItemDto | BaseItemDto[]) =>
      enqueueOnReceiver("PlayLast", Array.isArray(tracks) ? tracks : [tracks]),
    [enqueueOnReceiver],
  );
  const jumpOnReceiver = useCallback(
    (index: number) => {
      if (!remoteQueue || index === remoteIndex) return;
      if (index < 0 || index >= remoteQueue.length) return;
      void castOnReceiver(remoteQueue, index);
    },
    [remoteQueue, remoteIndex, castOnReceiver],
  );

  return {
    resumeRemote,
    togglePlayPauseRemote,
    stopRemote,
    setRepeatModeRemote,
    playNextRemote,
    addToQueueRemote,
    jumpOnReceiver,
  };
}

export type Receiver = ReturnType<typeof useMusicReceiver>;
