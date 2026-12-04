import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useEffect, useRef } from "react";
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
import type {
  MusicPlayerCore,
  MusicPlayerState,
  RepeatMode,
  SetMusicState,
} from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  sessionKey: string | null;
  isOffline: boolean;
  cast: ReturnType<typeof useMusicCast>;
  state: MusicPlayerState;
  setState: SetMusicState;
  reportPlaybackStopped: (
    track: BaseItemDto,
    positionTicks: number,
    sessionId: string | null,
  ) => Promise<void>;
}

/** Moves the queue between the phone and a Cast receiver, one place playing at a time. */
export function useMusicReceiver({
  core,
  api,
  userId,
  sessionKey,
  isOffline,
  cast: { castQueue, castState, client: castClient },
  state,
  setState,
  reportPlaybackStopped,
}: Params) {
  // Offline, the downloaded tracks stay on the phone: the receiver streams.
  const castConnected = castState === CastState.CONNECTED && !isOffline;

  // The session's end brings the queue back paused where the receiver was.
  // Nothing loads (resume does, as for a restored queue) and the old native
  // queue is dropped so next and previous do not walk it.
  const handBackFromReceiver = useCallback(
    (view: MusicCastRemoteView) => {
      core.queueGeneration.current += 1;
      // A phone that never played has no player, and a reset before setup rejects.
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

  // Only the Cast session's end hands the queue back, not a phone network drop.
  // iOS suspends the session in the background (state reads not connected),
  // and sends the state before the target: a Cast target still connected or
  // reconnecting holds the session.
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

  // The phone's play session ends with the hand-off, or the server lists it
  // playing beside the TV. Once: a later stop finds no session to report.
  const endPhoneSessionForReceiver = useCallback(() => {
    const open = core.phoneSessionOpen.current;
    core.phoneSessionOpen.current = false;
    const sessionId = state.playSessionId;
    // A downloaded track's session has no play session id and ends all the same.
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

  // The phone stops and the receiver plays. A hand-off ends the phone's play
  // session once the receiver took the queue: a refused one stays on the phone.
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
      // The player shows the part the receiver gets, not tracks it never reaches.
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

  // Connecting while the phone plays moves the queue to the receiver; a paused
  // one stays (the session may be for a film). Waits for the client too: iOS
  // reads connected before the session started, and a send then goes nowhere.
  const castReady = castConnected && !!castClient;
  const wasCastReady = useRef(castReady);
  // Resumes still fetching on the phone: the move waits for them as for a load.
  const phoneResumesRef = useRef(0);
  // Moved by a Play cast to the receiver: a phone resume in flight stops.
  const resumeSequenceRef = useRef(0);
  useEffect(() => {
    if (!castReady) {
      wasCastReady.current = false;
      return;
    }
    // A track still loading on the phone is judged once it plays.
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
  ]);

  // A tap cast to the receiver is the pick that counts: it spends the move
  // above and stops a start still loading on the phone. With none in flight
  // the phone's queue keeps loading: it plays if the TV turns the tap down.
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
    phoneResumesRef,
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
  // Shown once the receiver has it, or the player shows a mode it does not play in.
  const setRepeatModeRemote = useCallback(
    async (mode: RepeatMode) => {
      if (await setRepeatOnReceiver(mode)) setRepeatMode(mode);
    },
    [setRepeatMode, setRepeatOnReceiver],
  );
  // The receiver keeps one repeat mode while its app runs: each cast it plays
  // is told the phone's.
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
