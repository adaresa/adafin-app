import { useAtomValue } from "jotai";
import type React from "react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import {
  MusicPlayerContext,
  TVMusicPlayerProvider,
} from "@/features/music/player/context";
import {
  loadRepeatMode,
  loadShuffleEnabled,
  sessionKeyFor,
} from "@/features/music/player/storage";
import {
  defaultState,
  type MusicPlayerCore,
  type MusicPlayerState,
} from "@/features/music/player/types";
import { useEngineCallbacks } from "@/features/music/player/useEngineCallbacks";
import { useMusicModes } from "@/features/music/player/useMusicModes";
import {
  useMusicReceiver,
  useReceiverControls,
} from "@/features/music/player/useMusicReceiver";
import { useMusicReports } from "@/features/music/player/useMusicReports";
import { useMusicTransport } from "@/features/music/player/useMusicTransport";
import {
  usePlayerSettingsSync,
  usePlayerSetup,
} from "@/features/music/player/usePlayerSetup";
import { useQueueEdits } from "@/features/music/player/useQueueEdits";
import { useQueueLoader } from "@/features/music/player/useQueueLoader";
import { useQueuePersistence } from "@/features/music/player/useQueuePersistence";
import { useMusicCast } from "@/features/music/useMusicCast";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useNetworkStatus } from "@/providers/NetworkStatusProvider";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import { settingsAtom } from "@/utils/atoms/settings";

export { useMusicPlayer } from "@/features/music/player/context";
export type { RepeatMode } from "@/features/music/player/types";

const createCore = (): MusicPlayerCore => ({
  playerSetup: { current: null },
  playerReady: { current: false },
  sessionKey: { current: null },
  sessionGeneration: { current: 0 },
  startSequence: { current: 0 },
  progress: { current: 0 },
  loadingStartSeq: { current: 0 },
  phoneStart: { current: null },
  loadedOutOfOrder: { current: false },
  queueGeneration: { current: 0 },
  phoneSessionOpen: { current: false },
  hasLiveTrack: { current: false },
});

// The receiver has no command to remove, move or shuffle: those are dropped.
const ignoreOnReceiver = () => {};

/**
 * Wiring only: the layers in `features/music/player/` share `core` (refs read
 * at call time) and the state. Their order is the order their effects run in.
 */
const MobileMusicPlayerProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const settings = useAtomValue(settingsAtom);
  const { isConnected, serverConnected } = useNetworkStatus();
  const { subscribe } = useWebSocketContext();
  const isOffline = !isConnected || serverConnected === false;
  const cast = useMusicCast({ api, userId: user?.Id });
  const sessionKey = sessionKeyFor(user);
  const userId = user?.Id;
  const preferLocalAudio = settings?.preferLocalAudio;

  const coreRef = useRef<MusicPlayerCore | null>(null);
  if (!coreRef.current) coreRef.current = createCore();
  const core = coreRef.current;

  const [state, setState] = useState<MusicPlayerState>(() => ({
    ...defaultState,
    trackMediaInfoMap: {},
    repeatMode: loadRepeatMode(),
    shuffleEnabled: loadShuffleEnabled(),
  }));

  useEffect(() => {
    core.progress.current = state.progress;
  }, [state.progress, core]);

  const { isPlayerReady, ensurePlayerReady, playerReadyForControl } =
    usePlayerSetup(core);
  usePlayerSettingsSync(settings, state.repeatMode, isPlayerReady);
  useQueuePersistence({
    core,
    api,
    user,
    sessionKey,
    state,
    setState,
    ensurePlayerReady,
  });
  const reports = useMusicReports({ core, api, userId, state });
  const loader = useQueueLoader({
    core,
    api,
    userId,
    preferLocalAudio,
    isOffline,
    setState,
    ensurePlayerReady,
    reportPlaybackStart: reports.reportPlaybackStart,
  });
  const receiver = useMusicReceiver({
    core,
    api,
    userId,
    sessionKey,
    isOffline,
    cast,
    state,
    setState,
    reportPlaybackStopped: reports.reportPlaybackStopped,
  });
  const transport = useMusicTransport({
    core,
    api,
    userId,
    preferLocalAudio,
    isOffline,
    state,
    setState,
    playerReadyForControl,
    reportPlaybackStart: reports.reportPlaybackStart,
    reportCurrentStopped: reports.reportCurrentStopped,
    loadAndPlayQueue: loader.loadAndPlayQueue,
    loadRemainingTracksInBackground: loader.loadRemainingTracksInBackground,
    castReady: receiver.castReady,
    castTapped: receiver.castTapped,
    phoneResumesRef: receiver.phoneResumesRef,
    resumeSequenceRef: receiver.resumeSequenceRef,
  });
  const edits = useQueueEdits({
    core,
    api,
    userId,
    preferLocalAudio,
    state,
    setState,
    playerReadyForControl,
    prepareTrack: loader.prepareTrack,
    reportCurrentStopped: reports.reportCurrentStopped,
  });
  const { setRepeatMode, toggleShuffle } = useMusicModes(
    core,
    setState,
    subscribe,
  );
  const engine = useEngineCallbacks({
    core,
    api,
    userId,
    settings,
    state,
    setState,
  });
  const remote = receiver.remote;
  const onReceiver = useReceiverControls({
    remote,
    repeatMode: state.repeatMode,
    castOnReceiver: receiver.castOnReceiver,
    stop: transport.stop,
    setRepeatMode,
  });

  // While the receiver has the queue it is the player the screens show and drive.
  const remoteView = remote.view;
  const value = useMemo(
    () => ({
      ...state,
      ...(remoteView ?? {}),
      isPlayerReady,
      playTrack: transport.playTrack,
      playQueue: transport.playQueue,
      playAlbum: transport.playAlbum,
      playPlaylist: transport.playPlaylist,
      pause: remoteView ? remote.pause : transport.pause,
      resume: remoteView ? onReceiver.resumeRemote : transport.resume,
      togglePlayPause: remoteView
        ? onReceiver.togglePlayPauseRemote
        : transport.togglePlayPause,
      next: remoteView ? remote.next : transport.next,
      previous: remoteView ? remote.previous : transport.previous,
      seek: remoteView ? remote.seek : transport.seek,
      stop: remoteView ? onReceiver.stopRemote : transport.stop,
      addToQueue: remoteView ? onReceiver.addToQueueRemote : edits.addToQueue,
      playNext: remoteView ? onReceiver.playNextRemote : edits.playNext,
      removeFromQueue: remoteView ? ignoreOnReceiver : edits.removeFromQueue,
      moveInQueue: remoteView ? ignoreOnReceiver : edits.moveInQueue,
      reorderQueue: remoteView ? ignoreOnReceiver : edits.reorderQueue,
      clearQueue: remoteView ? ignoreOnReceiver : edits.clearQueue,
      jumpToIndex: remoteView ? onReceiver.jumpOnReceiver : edits.jumpToIndex,
      canEditQueue: !remoteView,
      setRepeatMode: remoteView
        ? onReceiver.setRepeatModeRemote
        : setRepeatMode,
      toggleShuffle: remoteView ? ignoreOnReceiver : toggleShuffle,
      setProgress: engine.setProgress,
      setDuration: engine.setDuration,
      setIsPlaying: engine.setIsPlaying,
      reportProgress: reports.reportPlaybackProgress,
      onTrackEnd: engine.onTrackEnd,
      syncFromTrackPlayer: engine.syncFromTrackPlayer,
      triggerLookahead: engine.triggerLookahead,
    }),
    [
      state,
      remoteView,
      isPlayerReady,
      transport.playTrack,
      transport.playQueue,
      transport.playAlbum,
      transport.playPlaylist,
      transport.pause,
      transport.resume,
      transport.togglePlayPause,
      transport.next,
      transport.previous,
      transport.seek,
      transport.stop,
      remote.pause,
      remote.next,
      remote.previous,
      remote.seek,
      onReceiver.resumeRemote,
      onReceiver.togglePlayPauseRemote,
      onReceiver.stopRemote,
      onReceiver.addToQueueRemote,
      onReceiver.playNextRemote,
      onReceiver.jumpOnReceiver,
      onReceiver.setRepeatModeRemote,
      edits.addToQueue,
      edits.playNext,
      edits.removeFromQueue,
      edits.moveInQueue,
      edits.reorderQueue,
      edits.clearQueue,
      edits.jumpToIndex,
      setRepeatMode,
      toggleShuffle,
      engine.setProgress,
      engine.setDuration,
      engine.setIsPlaying,
      engine.onTrackEnd,
      engine.syncFromTrackPlayer,
      engine.triggerLookahead,
      reports.reportPlaybackProgress,
    ],
  );

  return (
    <MusicPlayerContext.Provider value={value}>
      {children}
    </MusicPlayerContext.Provider>
  );
};

export const MusicPlayerProvider: React.FC<{ children: ReactNode }> =
  Platform.isTV ? TVMusicPlayerProvider : MobileMusicPlayerProvider;
