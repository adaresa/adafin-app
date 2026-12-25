import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import {
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
} from "expo-router";
import { useAtomValue, useStore } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, useWindowDimensions, View } from "react-native";
import {
  runOnJS,
  useAnimatedReaction,
  useSharedValue,
} from "react-native-reanimated";
import { PROGRESS_REPORT_INTERVAL } from "@/constants/Playback";
import { AutoSubtitleNotice } from "@/features/player/controls/AutoSubtitleNotice";
import { Controls } from "@/features/player/controls/Controls";
import { Controls as TVControls } from "@/features/player/controls/Controls.tv";
import { PlayerProvider } from "@/features/player/controls/contexts/PlayerContext";
import { VideoProvider } from "@/features/player/controls/contexts/VideoContext";
import { useMuteState } from "@/features/player/controls/hooks";
import { useClosePlayer } from "@/features/player/controls/PlayerTopBar";
import {
  PlaybackSpeedScope,
  updatePlaybackSpeedSettings,
} from "@/features/player/controls/utils/playback-speed-settings";
import {
  type DirectPlayerRoute,
  type DirectStream,
  useDirectPlayerMedia,
} from "@/features/player/direct/useDirectPlayerMedia";
import { useDirectPlayerRemote } from "@/features/player/direct/useDirectPlayerRemote";
import { useDirectPlayerReports } from "@/features/player/direct/useDirectPlayerReports";
import { useDirectPlayerSyncPlay } from "@/features/player/direct/useDirectPlayerSyncPlay";
import { useDirectPlayerTracks } from "@/features/player/direct/useDirectPlayerTracks";
import {
  buildNowPlayingMetadata,
  buildVideoSource,
} from "@/features/player/direct/videoSource";
import {
  PlayerBackdrop,
  PlayerError,
  PlayerLoading,
} from "@/features/player/PlayerStates";
import {
  isPlaceholderTick,
  needsResumeSeek,
} from "@/features/player/sessionPosition";
import { claimAutoResume, isStreamLost } from "@/features/player/streamLoss";
import { isLocalSubtitleIndex } from "@/features/player/subtitleIndex";
import {
  TVPlayerError,
  TVPlayerLoading,
} from "@/features/player/TVPlayerStates";
import { VideoPlayerView } from "@/features/player/VideoPlayerView";
import {
  enterLocalPlayback,
  leaveVideo,
} from "@/features/remote/localPlayback";
import type { LeftVideo } from "@/features/remote/playDevices";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useOrientation } from "@/hooks/useOrientation";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import usePlaybackSpeed from "@/hooks/usePlaybackSpeed";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useServerVersion } from "@/hooks/useServerVersion";
import type {
  MpvOnErrorEventPayload,
  MpvOnPlaybackStateChangePayload,
  MpvOnProgressEventPayload,
  MpvPlayerViewRef,
} from "@/modules";
import { useDownload } from "@/providers/DownloadProvider";
import { useInactivity } from "@/providers/InactivityProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { audioTimingAtom } from "@/utils/atoms/audioTiming";
import { getActivePlayerType, useSettings } from "@/utils/atoms/settings";
import { isSleepTimerDue, sleepTimerAtom } from "@/utils/atoms/sleepTimer";
import { subtitleTimingAtom } from "@/utils/atoms/subtitleTiming";
import { useMatchDisplayRefreshRate } from "@/utils/displayRefreshRate";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import {
  getPlayMethod,
  parseTranscodeReasons,
} from "@/utils/jellyfin/playMethod";
import { writeErrorLog } from "@/utils/log";
import { perfPlayerProgress } from "@/utils/perf/player";
import { perfStep } from "@/utils/perf/trace";
import { msToTicks, ticksToMs, ticksToSeconds } from "@/utils/time";
import { useVideoSession } from "@/utils/videoSession";

// So a remount resumes near where it left.
const URL_UPDATE_INTERVAL = 30000;

const LoadingScreen = Platform.isTV ? TVPlayerLoading : PlayerLoading;
const noop = () => {};

const ErrorScreen = Platform.isTV ? TVPlayerError : PlayerError;

export default function DirectPlayerPage() {
  const videoRef = useRef<MpvPlayerViewRef>(null);
  const api = useAtomValue(apiAtom);
  const { t } = useTranslation();
  const router = useRouter();
  const { settings, updateSettings } = useSettings();
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [isPlaybackStopped, setIsPlaybackStopped] = useState(false);
  // A ref: the view keeps its last onProgress, and a late tick would revive the session.
  const isPlaybackStoppedRef = useRef(false);
  const markPlaybackStopped = useCallback(() => {
    isPlaybackStoppedRef.current = true;
    setIsPlaybackStopped(true);
  }, []);
  const [showControls, _setShowControls] = useState(true);
  const [isPipMode, setIsPipMode] = useState(false);
  const [isZoomedToFill, setIsZoomedToFill] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // A ref: mpv stops ticking while paused, so a stale value would never be corrected.
  const isPlayingRef = useRef(false);
  const setPlaying = useCallback((playing: boolean) => {
    isPlayingRef.current = playing;
    setIsPlaying(playing);
  }, []);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);
  const [tracksReady, setTracksReady] = useState(false);
  const [hasPlaybackStarted, setHasPlaybackStarted] = useState(false);
  const [currentPlaybackSpeed, setCurrentPlaybackSpeed] = useState(1.0);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const [streamLost, setStreamLost] = useState(false);
  const { isConnected, serverConnected } = useNetworkStatus();
  const pauseWantedRef = useRef(false);
  const cacheSecondsRef = useRef<number | undefined>(undefined);
  const [showTechnicalInfo, setShowTechnicalInfo] = useState(false);
  const [locked, setLocked] = useState(false);
  // iOS: a swipe from the edge would leave a locked player. The group of player
  // screens is what it takes away, this one being the only one in it.
  const navigation = useNavigation();
  useEffect(() => {
    navigation.getParent()?.setOptions({ gestureEnabled: !locked });
  }, [navigation, locked]);
  const [currentAudioIndex, setCurrentAudioIndex] = useState<
    number | undefined
  >(undefined);
  const [currentSubtitleIndex, setCurrentSubtitleIndex] = useState<number>(-1);

  const { isMuted, playerMuted, toggleMute, reapplyPlayerMute } = useMuteState({
    playerRef: videoRef,
  });

  const progress = useSharedValue(0);
  // Until the engine reports from this stream, `progress` is not a position. By
  // identity: a refetch remounts the view at the start position, same URL or not.
  const livePositionStreamRef = useRef<DirectStream | null>(null);
  const isSeeking = useSharedValue(false);
  const cacheProgress = useSharedValue(0);
  const downloadedFiles = useDownload().getDownloadedItems();
  const { pauseInactivityTimer, resumeInactivityTimer } = useInactivity();
  const revalidateProgressCache = useInvalidatePlaybackProgressCache();
  const lightHapticFeedback = useHaptic("light");
  const setShowControls = useCallback(
    (show: boolean, options?: { quiet?: boolean }) => {
      _setShowControls(show);
      if (!options?.quiet) lightHapticFeedback();
    },
    [],
  );

  const route = useLocalSearchParams<
    DirectPlayerRoute & Record<string, string>
  >();
  const { itemId, mediaSourceId } = route;
  const { lockOrientation, restoreOrientation, coverUntilUpright } =
    useOrientation();
  // The music player reads it to leave a remote's command to the video.
  useVideoSession();

  const {
    offline,
    item,
    downloadedItem,
    itemStatus,
    stream,
    setStream,
    streamStatus,
    failure,
    refetchStreamRef,
    releaseStream,
    bitrateValue,
    effectiveBitrateValue,
    startTicks,
    audioIndex,
    subtitleIndex,
  } = useDirectPlayerMedia({
    route,
    isPlaybackStoppedRef,
    setTracksReady,
    // An in-place switch: the new item must not report at the old one's position.
    onNewItem: () => {
      setHasPlaybackStarted(false);
      setPlaybackFailed(false);
      setStreamLost(false);
      cacheSecondsRef.current = undefined;
      progress.set(0);
      livePositionStreamRef.current = null;
    },
  });

  useMatchDisplayRefreshRate(
    stream?.mediaSource.MediaStreams?.find((s) => s.Type === "Video")
      ?.RealFrameRate,
    settings.matchRefreshRate === true,
  );

  const playbackManager = usePlaybackManager({ item, isOffline: offline });
  const { nextItem, previousItem } = playbackManager;

  const {
    hasLivePosition,
    getSessionPositionTicks,
    startTicksRef,
    currentPlayStateInfo,
    reportProgress,
    reportPlaybackStopped,
  } = useDirectPlayerReports({
    item,
    itemId,
    stream,
    mediaSourceId,
    offline,
    startTicks,
    progress,
    livePositionStreamRef,
    playbackManager,
    isPlaying,
    isPlayingRef,
    isPlaybackStoppedRef,
    hasPlaybackStarted,
    currentAudioIndex,
    currentSubtitleIndex,
    isMuted,
  });

  const closePlayer = useClosePlayer();
  const {
    group,
    togglePlay: togglePlayInGroup,
    seek: seekInGroup,
    syncPlay,
    onSyncPlayAction,
    onEngineState,
    onEnginePosition,
  } = useDirectPlayerSyncPlay({
    videoRef,
    item,
    itemId,
    stream,
    offline,
    startTicks,
    isPlayingRef,
    close: closePlayer,
  });
  const inGroup = group !== null;

  const initialSeekDoneRef = useRef(false);
  const sourceStartRef = useRef<number | undefined>(undefined);
  // Pinned on mount: the seek must not follow the position written into the route.
  const initialPlaybackTicksRef = useRef<number>(startTicks);

  // No undefined guard: with no audio index, take the media's default.
  useEffect(() => {
    setCurrentAudioIndex(audioIndex);
  }, [audioIndex]);
  useEffect(() => {
    setCurrentSubtitleIndex(subtitleIndex);
  }, [subtitleIndex]);

  const { playbackSpeed: initialPlaybackSpeed } = usePlaybackSpeed(
    item,
    settings,
  );
  const speedBeforeHoldRef = useRef<number | null>(null);

  const handleSetPlaybackSpeed = useCallback(
    async (speed: number, scope: PlaybackSpeedScope) => {
      speedBeforeHoldRef.current = null;
      updatePlaybackSpeedSettings(
        speed,
        scope,
        item ?? undefined,
        settings,
        updateSettings,
      );
      setCurrentPlaybackSpeed(speed);
      await videoRef.current?.setSpeed?.(speed);
    },
    [item, settings, updateSettings],
  );

  const handleHoldSpeedStart = useCallback(async () => {
    if (speedBeforeHoldRef.current !== null) return;
    speedBeforeHoldRef.current = currentPlaybackSpeed;
    await videoRef.current?.setSpeed?.(settings?.holdToSpeedRate ?? 2.0);
  }, [currentPlaybackSpeed, settings?.holdToSpeedRate]);

  const handleHoldSpeedEnd = useCallback(async () => {
    const previousSpeed = speedBeforeHoldRef.current;
    if (previousSpeed === null) return;
    speedBeforeHoldRef.current = null;
    await videoRef.current?.setSpeed?.(previousSpeed);
  }, []);

  useEffect(() => {
    speedBeforeHoldRef.current = null;
  }, [item?.Id]);

  useEffect(() => {
    if (!tracksReady || !videoRef.current) return;
    if (initialSeekDoneRef.current) return;
    initialSeekDoneRef.current = true;
    const ticks = initialPlaybackTicksRef.current;
    // A second seek to where the source already started held the first frame.
    // In a group the server says where to go.
    if (!inGroup && needsResumeSeek(ticks, sourceStartRef.current)) {
      videoRef.current.seekTo(ticksToSeconds(ticks));
    }
  }, [tracksReady]);

  useEffect(() => {
    if (settings?.defaultVideoOrientation !== undefined) {
      lockOrientation(settings.defaultVideoOrientation);
    }
    return () => {
      restoreOrientation();
    };
  }, [settings?.defaultVideoOrientation, lockOrientation, restoreOrientation]);

  // The view's callbacks from before an in-place switch pass a check against the old route.
  const currentItemIdRef = useRef(itemId);
  useEffect(() => {
    currentItemIdRef.current = itemId;
  }, [itemId]);

  const togglePlayAlone = async () => {
    lightHapticFeedback();
    const wasPlaying = isPlayingRef.current;
    setPlaying(!wasPlaying);
    pauseWantedRef.current = wasPlaying;
    if (wasPlaying) {
      await videoRef.current?.pause();
    } else {
      videoRef.current?.play();
    }
  };

  const togglePlay = inGroup ? togglePlayInGroup : togglePlayAlone;

  const stop = useCallback(() => {
    router.setParams({
      playbackPosition: getSessionPositionTicks().toString(),
    });
    reportPlaybackStopped();
    releaseStream(stream);
    markPlaybackStopped();
    // Two 4K decoders OOM low-RAM devices.
    videoRef.current?.destroy().catch(() => {});
    revalidateProgressCache();
    resumeInactivityTimer();
    deactivateKeepAwake();
  }, [
    videoRef,
    reportPlaybackStopped,
    releaseStream,
    stream,
    markPlaybackStopped,
    getSessionPositionTicks,
    resumeInactivityTimer,
  ]);

  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  // What another device could go on with.
  const leftVideoRef = useRef<() => LeftVideo | null>(() => null);
  leftVideoRef.current = () =>
    Platform.isTV || !item || isLiveTvItem(item) || !hasLivePosition()
      ? null
      : {
          item,
          positionTicks: getSessionPositionTicks(),
          // A download's tracks are the file's here, not the server's.
          ...(offline
            ? {}
            : {
                mediaSourceId: stream?.mediaSource?.Id ?? undefined,
                audioIndex:
                  currentAudioIndex ??
                  stream?.mediaSource?.DefaultAudioStreamIndex ??
                  undefined,
                subtitleIndex: isLocalSubtitleIndex(currentSubtitleIndex)
                  ? undefined
                  : currentSubtitleIndex,
              }),
        };
  const closeRef = useRef(closePlayer);
  closeRef.current = closePlayer;
  useEffect(
    () =>
      Platform.isTV
        ? undefined
        : enterLocalPlayback({
            read: () => leftVideoRef.current(),
            close: () => closeRef.current(),
          }),
    [],
  );

  const store = useStore();
  // Checked as the video plays, not with a timer: Android stops those while the
  // screen is off.
  const sleepIfDue = () => {
    if (!isPlayingRef.current) return false;
    if (!isSleepTimerDue(store.get(sleepTimerAtom))) return false;
    store.set(sleepTimerAtom, null);
    pause();
    closePlayer({ quiet: true });
    return true;
  };
  // The others would be left waiting: a group has no sleep timer.
  useEffect(() => {
    if (inGroup) store.set(sleepTimerAtom, null);
  }, [inGroup, store]);
  const sleepIfDueRef = useRef(sleepIfDue);
  sleepIfDueRef.current = sleepIfDue;
  // One that ran out on a paused video must not stop it when the viewer goes on.
  // Between two episodes nobody paused anything: there it still stops the next.
  const playedItemRef = useRef<string | null>(null);
  const pausedItemRef = useRef<string | null>(null);
  const markPlaying = useCallback(() => {
    const current = currentItemIdRef.current;
    if (
      pausedItemRef.current === current &&
      isSleepTimerDue(store.get(sleepTimerAtom))
    )
      store.set(sleepTimerAtom, null);
    playedItemRef.current = current;
    pausedItemRef.current = null;
  }, [store]);
  const markPaused = useCallback(() => {
    if (playedItemRef.current === currentItemIdRef.current)
      pausedItemRef.current = currentItemIdRef.current;
  }, []);

  // Expo Router has no `beforeRemove`: the removal is held long enough to stop.
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(!leaving, ({ repeat }) => {
    coverUntilUpright();
    leaveVideo(leftVideoRef.current());
    stopRef.current();
    setLeaving(true);
    repeat();
  });

  // Refs: a shared value written from JS reads back late (shared-value-js-write-lands-later).
  const lastUrlUpdateTimeRef = useRef(0);
  const lastProgressReportTimeRef = useRef(0);
  const wasJustSeekingRef = useRef(false);
  const markSeekEnded = useCallback(() => {
    wasJustSeekingRef.current = true;
  }, []);
  useAnimatedReaction(
    () => isSeeking.get(),
    (currentSeeking, previousSeeking) => {
      if (previousSeeking && !currentSeeking) runOnJS(markSeekEnded)();
    },
    [],
  );

  const onProgress = useCallback(
    async (data: { nativeEvent: MpvOnProgressEventPayload }) => {
      if (isPlaybackStoppedRef.current) return;
      // The previous item's last tick after an in-place switch would become the next one's start.
      if (!item?.Id || item.Id !== itemId || !stream) return;
      if (item.Id !== currentItemIdRef.current) return;

      const { position, cacheSeconds } = data.nativeEvent;
      // Also while this viewer scrubs: the group goes on meanwhile.
      onEnginePosition(position);
      if (isSeeking.get()) return;
      // ExoPlayer and mpv send a 0:00 tick before they have a position.
      if (
        isPlaceholderTick(position, startTicksRef.current, hasLivePosition())
      ) {
        return;
      }
      livePositionStreamRef.current = stream;
      cacheSecondsRef.current = cacheSeconds;
      perfPlayerProgress(position);

      const currentTime = position * 1000;
      if (isBuffering) setIsBuffering(false);
      progress.set(currentTime);
      if (cacheSeconds !== undefined && cacheSeconds > 0) {
        cacheProgress.set(currentTime + cacheSeconds * 1000);
      }
      if (sleepIfDueRef.current()) return;

      const now = Date.now();
      const justSeeked = wasJustSeekingRef.current;
      wasJustSeekingRef.current = false;
      if (
        justSeeked ||
        now - lastUrlUpdateTimeRef.current > URL_UPDATE_INTERVAL
      ) {
        router.setParams({
          playbackPosition: msToTicks(currentTime).toString(),
        });
        lastUrlUpdateTimeRef.current = now;
      }
      if (
        !justSeeked &&
        now - lastProgressReportTimeRef.current < PROGRESS_REPORT_INTERVAL
      ) {
        return;
      }
      lastProgressReportTimeRef.current = now;
      const progressInfo = currentPlayStateInfo();
      if (progressInfo) reportProgress(stream, progressInfo);
    },
    [
      currentPlayStateInfo,
      reportProgress,
      item?.Id,
      itemId,
      currentAudioIndex,
      currentSubtitleIndex,
      mediaSourceId,
      stream,
      hasLivePosition,
      isSeeking,
      isBuffering,
    ],
  );

  const sessionSkipSeconds = useMemo(
    () => ({
      forward: settings.forwardSkipTime,
      backward: settings.rewindSkipTime,
    }),
    [settings.forwardSkipTime, settings.rewindSkipTime],
  );

  const nowPlayingMetadata = useMemo(
    () => (item && api ? buildNowPlayingMetadata(item, api) : undefined),
    [item, api],
  );

  const videoSource = useMemo(
    () =>
      stream?.url
        ? buildVideoSource({
            stream,
            startTicks,
            api,
            audioIndex,
            offline,
            settings,
            // As the stream opens: coming or going later must not load it again.
            autoplay: !inGroup,
          })
        : undefined,
    [
      stream?.url,
      stream?.mediaSource,
      stream?.requiredHttpHeaders,
      startTicks,
      api?.basePath,
      api?.accessToken,
      audioIndex,
      offline,
      settings.mpvCacheEnabled,
      settings.mpvCacheSeconds,
      settings.mpvDemuxerMaxBytes,
      settings.mpvDemuxerMaxBackBytes,
      settings.mpvVoDriver,
    ],
  );

  // Android's props wait until the app is in front again, and the group does not.
  useEffect(() => {
    if (isPipMode)
      void videoRef.current
        ?.updateInPictureInPicture?.({
          source: videoSource,
          nowPlayingMetadata,
          syncPlay,
        })
        .catch(() => {});
  }, [isPipMode, videoSource, nowPlayingMetadata, syncPlay]);

  useEffect(() => {
    sourceStartRef.current = videoSource?.startPosition;
  }, [videoSource?.startPosition]);

  const onPlaybackStateChanged = useCallback(
    async (e: { nativeEvent: MpvOnPlaybackStateChangePayload }) => {
      const { isPaused, isPlaying: playing, isLoading } = e.nativeEvent;
      onEngineState(e.nativeEvent);
      // It waits for the others with its first frame up, and may never have played.
      if (inGroup && e.nativeEvent.isReadyToSeek) {
        setHasPlaybackStarted(true);
        setIsBuffering(false);
      }
      if (playing) {
        // Before the ticks that follow; the engine says so once for each start.
        markPlaying();
        pauseWantedRef.current = false;
        setPlaying(true);
        setIsBuffering(false);
        setHasPlaybackStarted(true);
        setPlaybackFailed(false);
        pauseInactivityTimer();
        await activateKeepAwakeAsync();
        return;
      }
      if (isPaused) {
        if (
          !offline &&
          // There the others may have paused it.
          !inGroup &&
          !isPlaybackStoppedRef.current &&
          settings.mpvCacheEnabled !== "no" &&
          getActivePlayerType(settings) === "mpv" &&
          hasLivePosition() &&
          isStreamLost({
            pauseWanted: pauseWantedRef.current,
            positionMs: ticksToMs(getSessionPositionTicks()),
            durationMs: ticksToMs(item?.RunTimeTicks ?? undefined),
            cacheSeconds: cacheSecondsRef.current ?? Number.POSITIVE_INFINITY,
          })
        ) {
          setStreamLost(true);
        }
        markPaused();
        setPlaying(false);
        resumeInactivityTimer();
        await deactivateKeepAwake();
        return;
      }
      if (isLoading !== undefined) setIsBuffering(isLoading);
    },
    [
      inGroup,
      onEngineState,
      setPlaying,
      pauseInactivityTimer,
      resumeInactivityTimer,
      offline,
      settings,
      hasLivePosition,
      getSessionPositionTicks,
      item?.RunTimeTicks,
    ],
  );

  const onPictureInPictureChange = useCallback(
    (e: { nativeEvent: { isActive: boolean } }) => {
      const { isActive } = e.nativeEvent;
      setIsPipMode(isActive);
      if (isActive) _setShowControls(false);
    },
    [],
  );

  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);

  const startPictureInPicture = useCallback(async () => {
    _setShowControls(false);
    setIsPipMode(true);
    return videoRef.current?.startPictureInPicture?.();
  }, []);

  const play = useCallback(() => {
    pauseWantedRef.current = false;
    videoRef.current?.play?.();
  }, []);
  const pause = useCallback(() => {
    pauseWantedRef.current = true;
    videoRef.current?.pause?.();
  }, []);

  const seek = useCallback(
    (position: number) => {
      if (inGroup) return seekInGroup(position);
      // Before the first position, a seek to 0:00 would look like a placeholder tick.
      if (stream && !hasLivePosition()) {
        progress.set(position);
        livePositionStreamRef.current = stream;
      }
      videoRef.current?.seekTo?.(position / 1000);
    },
    [stream, hasLivePosition, progress, inGroup, seekInGroup],
  );

  // The engine keeps its delay from one file to the next, so 0 is set too.
  const subtitleTiming = useAtomValue(subtitleTimingAtom);
  const subtitleDelay =
    subtitleTiming?.itemId === itemId ? subtitleTiming.seconds : 0;
  useEffect(() => {
    if (!tracksReady) return;
    void videoRef.current?.setSubtitleDelay?.(subtitleDelay);
  }, [tracksReady, subtitleDelay]);
  const audioDelay = useAtomValue(audioTimingAtom);
  useEffect(() => {
    if (tracksReady) void videoRef.current?.setAudioDelay?.(audioDelay);
  }, [tracksReady, audioDelay]);

  const {
    applySubtitleSelection,
    handleAudioIndexChange,
    handleSubtitleIndexChange,
    handleBitrateChange,
    autoSubtitleNotice,
    clearAutoSubtitleNotice,
    goToItem,
    addSubtitleFile,
    handleRefreshSubtitleTracks,
  } = useDirectPlayerTracks({
    videoRef,
    stream,
    setStream,
    refetchStreamRef,
    item,
    itemId,
    offline,
    settings,
    serverVersion,
    bitrateValue,
    effectiveBitrateValue,
    currentAudioIndex,
    setCurrentAudioIndex,
    currentSubtitleIndex,
    setCurrentSubtitleIndex,
    getSessionPositionTicks,
    isMuted,
    tracksReady,
    setTracksReady,
    isPipMode,
    isVideoLoaded,
    isMounted,
    isPlaybackStopped,
    windowWidth,
    windowHeight,
  });

  useDirectPlayerRemote({
    item,
    stream,
    offline,
    settings,
    isPlayingRef,
    isPlaybackStoppedRef,
    progress,
    seek,
    togglePlay,
    toggleMute,
    stop,
    showControls: () => setShowControls(true, { quiet: true }),
    nextItem,
    previousItem,
    goToItem,
    group,
    handleAudioIndexChange,
    handleSubtitleIndexChange,
    currentPlayStateInfo,
    reportProgress,
  });

  const handleToggleTechnicalInfo = useCallback(() => {
    setShowTechnicalInfo((prev) => !prev);
  }, []);
  const getTechnicalInfo = useCallback(async () => {
    return (await videoRef.current?.getTechnicalInfo?.()) ?? {};
  }, []);
  const playMethod = useMemo(
    () => (stream?.url ? getPlayMethod(stream, offline) : undefined),
    [stream, offline],
  );
  const transcodeReasons = useMemo<string[]>(
    () => parseTranscodeReasons(stream?.mediaSource?.TranscodingUrl),
    [stream?.mediaSource?.TranscodingUrl],
  );

  const handleZoomToggle = useCallback(async () => {
    const newZoomState = !isZoomedToFill;
    await videoRef.current?.setZoomedToFill?.(newZoomState);
    setIsZoomedToFill(newZoomState);
  }, [isZoomedToFill]);

  useEffect(() => {
    if (!isVideoLoaded || !videoRef.current) return;
    // Everybody watches at the same speed.
    if (inGroup) {
      setCurrentPlaybackSpeed(1);
      void videoRef.current?.setSpeed?.(1);
      return;
    }
    if (initialPlaybackSpeed !== 1.0) {
      setCurrentPlaybackSpeed(initialPlaybackSpeed);
      void videoRef.current?.setSpeed?.(initialPlaybackSpeed);
    }
  }, [isVideoLoaded, initialPlaybackSpeed, inGroup]);

  // The same item from where it stopped, as a new screen: a new session, and a
  // new player in place of the one that failed.
  const retry = () => {
    const { itemId: _itemId, ...rest } = route;
    router.replace({
      pathname: "/player/direct-player",
      params: {
        ...rest,
        itemId,
        // Without the item its resume point is unknown, and 0 would start over.
        ...(item
          ? { playbackPosition: getSessionPositionTicks().toString() }
          : {}),
      },
    });
  };

  const lastLoadedRef = useRef<{
    item: BaseItemDto;
    stream: DirectStream;
  } | null>(null);

  const online = isConnected && serverConnected === true;
  useEffect(() => {
    if (!streamLost || !online) return;
    setStreamLost(false);
    if (claimAutoResume(itemId, ticksToMs(getSessionPositionTicks()))) {
      retry();
    } else {
      setPlaybackFailed(true);
    }
  }, [streamLost, online]);

  const loaded =
    !itemStatus.isLoading && !streamStatus.isLoading && item && stream
      ? { item, stream }
      : null;
  if (loaded) lastLoadedRef.current = loaded;
  // The group's next video goes into the same view: without it Android closes picture in
  // picture. Another stream of the same video needs a new view, as its URL can be the same.
  const last = lastLoadedRef.current;
  const kept = inGroup && last?.item.Id !== itemId ? last : null;
  // In the small window nobody reads an error, and the one after it needs the view.
  if ((itemStatus.isError || streamStatus.isError) && !(isPipMode && kept)) {
    return (
      <ErrorScreen
        item={item}
        message={failure ?? t("player.error_message")}
        onRetry={retry}
      />
    );
  }
  const shown = loaded ?? kept;
  if (!shown) return <LoadingScreen item={item} />;

  const sharedControls = {
    mediaSource: shown.stream.mediaSource,
    item: shown.item,
    togglePlay,
    isPlaying,
    isSeeking,
    progress,
    cacheProgress,
    // The engine reports neither until its first frame.
    isBuffering: isBuffering || !hasPlaybackStarted,
    isZoomedToFill,
    onZoomToggle: handleZoomToggle,
    playbackSpeed: currentPlaybackSpeed,
    setPlaybackSpeed: handleSetPlaybackSpeed,
    showControls,
    setShowControls,
    play,
    pause,
    seek,
    downloadedFiles,
    showTechnicalInfo,
    onToggleTechnicalInfo: handleToggleTechnicalInfo,
    getTechnicalInfo,
    playMethod,
    transcodeReasons,
  };

  return (
    <OfflineModeProvider isOffline={offline}>
      <PlayerProvider
        playerRef={videoRef}
        item={shown.item}
        mediaSource={shown.stream.mediaSource}
        isVideoLoaded={isVideoLoaded}
        tracksReady={tracksReady}
        downloadedItem={downloadedItem}
      >
        <VideoProvider>
          <View
            style={{
              flex: 1,
              backgroundColor: "black",
              height: "100%",
              width: "100%",
            }}
          >
            <View
              style={{
                display: "flex",
                width: "100%",
                height: "100%",
                position: "relative",
                flexDirection: "column",
                justifyContent: "center",
              }}
            >
              <VideoPlayerView
                ref={videoRef}
                source={videoSource}
                style={{ width: "100%", height: "100%" }}
                nowPlayingMetadata={nowPlayingMetadata}
                // TV remote keys go to JS: a session took Play/Pause and undid the toggle.
                backgroundPlayback={!Platform.isTV}
                sessionSkipSeconds={sessionSkipSeconds}
                liveStream={
                  shown.item.Type === "Program" ||
                  shown.item.Type === "TvChannel"
                }
                onProgress={onProgress}
                onPlaybackStateChange={onPlaybackStateChanged}
                onPictureInPictureChange={onPictureInPictureChange}
                syncPlay={syncPlay}
                onSyncPlayAction={onSyncPlayAction}
                onLoad={() => {
                  perfStep("player.firstFrame", "load");
                  setIsVideoLoaded(true);
                }}
                onError={(e: { nativeEvent: MpvOnErrorEventPayload }) => {
                  console.error("Video Error:", e.nativeEvent);
                  setPlaybackFailed(true);
                  writeErrorLog(
                    "Video playback error",
                    e.nativeEvent?.error ?? e.nativeEvent,
                  );
                }}
                onTracksReady={() => {
                  setTracksReady(true);
                  reapplyPlayerMute();
                  void applySubtitleSelection(currentSubtitleIndex);
                }}
              />
              <AutoSubtitleNotice
                notice={autoSubtitleNotice}
                onDismiss={clearAutoSubtitleNotice}
              />
              {/* The controls over it carry the title and the spinner. */}
              {!hasPlaybackStarted && <PlayerBackdrop item={item} />}
            </View>
            {isMounted &&
              !isPipMode &&
              (!loaded ? (
                <LoadingScreen item={item} />
              ) : playbackFailed || streamLost ? (
                <ErrorScreen
                  item={item}
                  title={
                    streamLost ? t("player.connection_lost_title") : undefined
                  }
                  message={t(
                    streamLost
                      ? "player.connection_lost_message"
                      : "player.error_message",
                  )}
                  onRetry={retry}
                />
              ) : Platform.isTV ? (
                <TVControls
                  {...sharedControls}
                  audioIndex={currentAudioIndex}
                  subtitleIndex={currentSubtitleIndex}
                  onAudioIndexChange={handleAudioIndexChange}
                  onSubtitleIndexChange={handleSubtitleIndexChange}
                  onBitrateChange={handleBitrateChange}
                  isMuted={playerMuted}
                  onToggleMute={toggleMute}
                  previousItem={previousItem}
                  nextItem={nextItem}
                  goToItem={goToItem}
                  onRefreshSubtitleTracks={handleRefreshSubtitleTracks}
                  addSubtitleFile={addSubtitleFile}
                />
              ) : (
                <Controls
                  {...sharedControls}
                  startPictureInPicture={startPictureInPicture}
                  locked={locked}
                  setLocked={setLocked}
                  api={api}
                  onHoldSpeedStart={handleHoldSpeedStart}
                  onHoldSpeedEnd={handleHoldSpeedEnd}
                  {...(group && {
                    group,
                    // The group decides when it plays, and how fast.
                    play: noop,
                    pause: noop,
                    setPlaybackSpeed: undefined,
                    onHoldSpeedStart: undefined,
                    onHoldSpeedEnd: undefined,
                  })}
                />
              ))}
          </View>
        </VideoProvider>
      </PlayerProvider>
    </OfflineModeProvider>
  );
}
