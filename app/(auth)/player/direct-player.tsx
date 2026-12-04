import type {
  BaseItemDto,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { File } from "expo-file-system";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, usePreventRemove } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  PixelRatio,
  Platform,
  useWindowDimensions,
  View,
} from "react-native";
import {
  runOnJS,
  useAnimatedReaction,
  useSharedValue,
} from "react-native-reanimated";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { PROGRESS_REPORT_INTERVAL } from "@/constants/Playback";
import { AutoSubtitleNotice } from "@/features/player/controls/AutoSubtitleNotice";
import { Controls } from "@/features/player/controls/Controls";
import { Controls as TVControls } from "@/features/player/controls/Controls.tv";
import { PlayerProvider } from "@/features/player/controls/contexts/PlayerContext";
import { VideoProvider } from "@/features/player/controls/contexts/VideoContext";
import {
  useAutoSubtitlesOnMute,
  useMuteState,
} from "@/features/player/controls/hooks";
import {
  PlaybackSpeedScope,
  updatePlaybackSpeedSettings,
} from "@/features/player/controls/utils/playback-speed-settings";
import {
  type DirectPlayerRoute,
  type DirectStream,
  useDirectPlayerMedia,
} from "@/features/player/direct/useDirectPlayerMedia";
import { useDirectPlayerReports } from "@/features/player/direct/useDirectPlayerReports";
import {
  buildNowPlayingMetadata,
  buildVideoSource,
} from "@/features/player/direct/videoSource";
import {
  isPlaceholderTick,
  needsResumeSeek,
} from "@/features/player/sessionPosition";
import {
  isLocalSubtitleIndex,
  localSubtitleIndex,
  toServerSubtitleIndex,
} from "@/features/player/subtitleIndex";
import {
  applySubtitleStyle,
  buildSubtitleStyle,
} from "@/features/player/subtitleStyle";
import { VideoPlayerView } from "@/features/player/VideoPlayerView";
import { createVolumeStepper } from "@/features/player/volumeStepper";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { useOrientation } from "@/hooks/useOrientation";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import usePlaybackSpeed from "@/hooks/usePlaybackSpeed";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useWebSocket } from "@/hooks/useWebsockets";
import type {
  MpvOnErrorEventPayload,
  MpvOnPlaybackStateChangePayload,
  MpvOnProgressEventPayload,
  MpvPlayerViewRef,
} from "@/modules";
import { getSystemVolumeAsync, setSystemVolume } from "@/modules/system-volume";
import { useDownload } from "@/providers/DownloadProvider";
import { useInactivity } from "@/providers/InactivityProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { getSubtitlesForItem } from "@/utils/atoms/downloadedSubtitles";
import { getActivePlayerType, useSettings } from "@/utils/atoms/settings";
import type { BitrateRequest } from "@/utils/bitrate";
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "@/utils/jellyfin/getDefaultPlaySettings";
import {
  getPlayMethod,
  parseTranscodeReasons,
} from "@/utils/jellyfin/playMethod";
import {
  applyMpvSubtitleSelection,
  getExternalSubtitleUrl,
  isImageBasedSubtitle,
  resolveAudioSwitch,
} from "@/utils/jellyfin/subtitleUtils";
import { writeErrorLog } from "@/utils/log";
import { perfPlayerProgress } from "@/utils/perf/player";
import { perfStep } from "@/utils/perf/trace";
import {
  getEffectiveSubtitleMarginY,
  getEffectiveSubtitleScale,
} from "@/utils/subtitles";
import { msToTicks, ticksToSeconds } from "@/utils/time";
import { useVideoSession } from "@/utils/videoSession";

/** The route is written back every 30 s, so a remount resumes near where it left. */
const URL_UPDATE_INTERVAL = 30000;

const fullScreen = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: "black",
  justifyContent: "center",
  alignItems: "center",
} as const;

// Spec: features/player/directPlayerPage.test.tsx. It cannot sit next to
// this file, Expo Router turns everything under app/ into a route.
export default function DirectPlayerPage() {
  const videoRef = useRef<MpvPlayerViewRef>(null);
  const api = useAtomValue(apiAtom);
  const { t } = useTranslation();
  const router = useRouter();
  const { settings, updateSettings } = useSettings();
  // Where a matched alternate version starts; a cached answer will do.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [isPlaybackStopped, setIsPlaybackStopped] = useState(false);
  // Already set when a report is built: the view keeps the onProgress it last
  // rendered with, and a tick in flight after the stop would revive the session.
  const isPlaybackStoppedRef = useRef(false);
  const markPlaybackStopped = useCallback(() => {
    isPlaybackStoppedRef.current = true;
    setIsPlaybackStopped(true);
  }, []);
  const [showControls, _setShowControls] = useState(true);
  const [isPipMode, setIsPipMode] = useState(false);
  const [isZoomedToFill, setIsZoomedToFill] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // Already correct when a report is built; mpv stops ticking while paused,
  // so a tick with the old value would never be corrected.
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
  const [showTechnicalInfo, setShowTechnicalInfo] = useState(false);
  const [currentAudioIndex, setCurrentAudioIndex] = useState<
    number | undefined
  >(undefined);
  const [currentSubtitleIndex, setCurrentSubtitleIndex] = useState<number>(-1);

  // The device volume and the player's own mute, combined.
  const { isMuted, toggleMute, reapplyPlayerMute } = useMuteState({
    playerRef: videoRef,
  });

  const progress = useSharedValue(0);
  // The stream the engine has reported a position from: until then `progress`
  // is not a position. By identity: a refetch remounts the view, which starts
  // over from the start position even with the same URL.
  const livePositionStreamRef = useRef<DirectStream | null>(null);
  const isSeeking = useSharedValue(false);
  const cacheProgress = useSharedValue(0);
  const downloadedFiles = useDownload().getDownloadedItems();
  const { pauseInactivityTimer, resumeInactivityTimer } = useInactivity();
  const revalidateProgressCache = useInvalidatePlaybackProgressCache();
  const lightHapticFeedback = useHaptic("light");
  const setShowControls = useCallback((show: boolean) => {
    _setShowControls(show);
    lightHapticFeedback();
  }, []);

  const route = useLocalSearchParams<
    DirectPlayerRoute & Record<string, string>
  >();
  const { itemId, mediaSourceId } = route;
  const { lockOrientation, unlockOrientation } = useOrientation();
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
    // The page is reused across an in-place switch: the new item must not
    // report at the old one's position before its playback starts.
    onNewItem: () => {
      setHasPlaybackStarted(false);
      progress.set(0);
      livePositionStreamRef.current = null;
    },
  });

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

  const initialSeekDoneRef = useRef(false);
  // Where the loaded source started mpv, for the resume seek.
  const sourceStartRef = useRef<number | undefined>(undefined);
  // Pinned on mount: the seek must not follow the position written back into
  // the route. A missing one still resumes through the source's startPosition.
  const initialPlaybackTicksRef = useRef<number>(startTicks);

  // No undefined guard: a new episode with no audio index takes the media's
  // default, not the previous episode's track.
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
  // A long-press speed applies to the player only, never to the saved speeds.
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

  // A new item applies its own speed: a release must not restore the old one's.
  useEffect(() => {
    speedBeforeHoldRef.current = null;
  }, [item?.Id]);

  useEffect(() => {
    if (!tracksReady || !videoRef.current) return;
    if (initialSeekDoneRef.current) return;
    initialSeekDoneRef.current = true;
    const ticks = initialPlaybackTicksRef.current;
    // Already started there from the source: a second seek held the first frame.
    if (needsResumeSeek(ticks, sourceStartRef.current)) {
      videoRef.current.seekTo(ticksToSeconds(ticks));
    }
  }, [tracksReady]);

  useEffect(() => {
    if (settings?.defaultVideoOrientation) {
      lockOrientation(settings.defaultVideoOrientation);
    }
    return () => {
      unlockOrientation();
    };
  }, [settings?.defaultVideoOrientation, lockOrientation, unlockOrientation]);

  // The item as of the last commit: the view's callbacks from before an
  // in-place switch agree with the old route and pass a check against it.
  const currentItemIdRef = useRef(itemId);
  useEffect(() => {
    currentItemIdRef.current = itemId;
  }, [itemId]);

  const togglePlay = async () => {
    lightHapticFeedback();
    // The ref, so two taps in one render don't cancel each other.
    const wasPlaying = isPlayingRef.current;
    setPlaying(!wasPlaying);
    if (wasPlaying) {
      await videoRef.current?.pause();
    } else {
      videoRef.current?.play();
    }
  };

  const stop = useCallback(() => {
    router.setParams({
      playbackPosition: getSessionPositionTicks().toString(),
    });
    reportPlaybackStopped();
    // A remote Stop can leave the page up: give the stream back now.
    releaseStream(stream);
    markPlaybackStopped();
    // The decoder goes before the next screen mounts, or two 4K decoders OOM
    // low-RAM devices. Native stop() is idempotent.
    videoRef.current?.destroy().catch(() => {});
    revalidateProgressCache();
    resumeInactivityTimer();
    // The wakelock is only released on pause: leaving mid-play would keep it.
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

  // Stop before the screen goes, whichever way it is left. Expo Router 58 has
  // no `beforeRemove`: the removal is held long enough to stop.
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(!leaving, ({ repeat }) => {
    stopRef.current();
    setLeaving(true);
    repeat();
  });

  // The intervals live in JS refs: a shared value written from JS reads back
  // late, and ticks handled back to back would each see the old time.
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
      if (isSeeking.get() || isPlaybackStoppedRef.current) return;
      // The previous episode's last tick after an in-place switch: written to
      // the route or reported, it would become the next one's start.
      if (!item?.Id || item.Id !== itemId || !stream) return;
      if (item.Id !== currentItemIdRef.current) return;

      const { position, cacheSeconds } = data.nativeEvent;
      // A 0:00 tick before the engine has a position would move a resumed
      // session to the start (ExoPlayer and mpv's own time-pos send one).
      if (
        isPlaceholderTick(position, startTicksRef.current, hasLivePosition())
      ) {
        return;
      }
      livePositionStreamRef.current = stream;
      perfPlayerProgress(position);

      const currentTime = position * 1000;
      if (isBuffering) setIsBuffering(false);
      progress.set(currentTime);
      if (cacheSeconds !== undefined && cacheSeconds > 0) {
        cacheProgress.set(currentTime + cacheSeconds * 1000);
      }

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
      // A heartbeat, or at once after a seek: per tick would be a request a
      // second, and a downloads database write for a download.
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

  // A headset, a car or the notification skips what the on-screen buttons do.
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

  useEffect(() => {
    sourceStartRef.current = videoSource?.startPosition;
  }, [videoSource?.startPosition]);

  // Commands sent back to back each make a step (volumeStepper.test.ts).
  const remoteVolume = useMemo(
    () => createVolumeStepper(getSystemVolumeAsync, setSystemVolume),
    [],
  );
  const volumeUpCb = useCallback(async () => {
    if (Platform.isTV) return;
    await remoteVolume.step(0.1);
  }, [remoteVolume]);
  // The player's mute, not the device's: leaving muted must not strand the
  // device at zero.
  const toggleMuteCb = useCallback(async () => {
    toggleMute();
  }, [toggleMute]);
  const volumeDownCb = useCallback(async () => {
    if (Platform.isTV) return;
    await remoteVolume.step(-0.1);
  }, [remoteVolume]);
  const setVolumeCb = useCallback(
    async (newVolume: number) => {
      if (Platform.isTV) return;
      remoteVolume.set(Math.max(0, Math.min(newVolume, 100)) / 100);
    },
    [remoteVolume],
  );

  useWebSocket({
    isPlaying,
    togglePlay,
    stopPlayback: stop,
    offline,
    toggleMute: toggleMuteCb,
    volumeUp: volumeUpCb,
    volumeDown: volumeDownCb,
    setVolume: setVolumeCb,
  });

  const onPlaybackStateChanged = useCallback(
    async (e: { nativeEvent: MpvOnPlaybackStateChangePayload }) => {
      const { isPaused, isPlaying: playing, isLoading } = e.nativeEvent;
      if (playing) {
        setPlaying(true);
        setIsBuffering(false);
        setHasPlaybackStarted(true);
        pauseInactivityTimer();
        await activateKeepAwakeAsync();
        return;
      }
      if (isPaused) {
        setPlaying(false);
        resumeInactivityTimer();
        await deactivateKeepAwake();
        return;
      }
      if (isLoading !== undefined) setIsBuffering(isLoading);
    },
    [setPlaying, pauseInactivityTimer, resumeInactivityTimer],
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
    // Controls off first, so the window captures a clean view.
    _setShowControls(false);
    setIsPipMode(true);
    return videoRef.current?.startPictureInPicture?.();
  }, []);

  const play = useCallback(() => {
    videoRef.current?.play?.();
  }, []);
  const pause = useCallback(() => {
    videoRef.current?.pause?.();
  }, []);

  const seek = useCallback(
    (position: number) => {
      // A seek before the first position is the position: a seek to 0:00
      // looks like the engine's own placeholder tick otherwise.
      if (stream && !hasLivePosition()) {
        progress.set(position);
        livePositionStreamRef.current = stream;
      }
      videoRef.current?.seekTo?.(position / 1000);
    },
    [stream, hasLivePosition, progress],
  );

  /**
   * Opens the route again with new parameters, from the live position. The
   * decoder goes first: Expo Router holds both players for a moment, and two
   * decoders OOM low-RAM devices.
   */
  const reopen = useCallback(
    (params: Record<string, string>) => {
      videoRef.current?.destroy().catch(() => {});
      router.replace(
        `player/direct-player?${new URLSearchParams(params).toString()}` as any,
      );
    },
    [router],
  );

  /** A same-item re-negotiation with new tracks or quality. */
  const replaceWithTrackSelection = useCallback(
    (params: {
      subtitleIndex?: string;
      audioIndex?: string;
      bitrateValue?: string;
    }) =>
      reopen({
        itemId: item?.Id ?? "",
        audioIndex: params.audioIndex ?? String(currentAudioIndex ?? ""),
        // A local subtitle lives only in the dying player: ask for none.
        subtitleIndex:
          params.subtitleIndex ??
          String(toServerSubtitleIndex(currentSubtitleIndex)),
        mediaSourceId: stream?.mediaSource?.Id ?? "",
        bitrateValue: params.bitrateValue ?? effectiveBitrateValue.toString(),
        playbackPosition: getSessionPositionTicks().toString(),
      }),
    [
      reopen,
      item?.Id,
      currentAudioIndex,
      currentSubtitleIndex,
      stream?.mediaSource?.Id,
      effectiveBitrateValue,
      getSessionPositionTicks,
    ],
  );

  const handleAudioIndexChange = useCallback(
    async (index: number) => {
      setCurrentAudioIndex(index);
      // A transcode carries one audio track, a direct stream no external one:
      // either needs a new stream.
      const target = resolveAudioSwitch(stream?.mediaSource, index);
      if (target.reload) {
        replaceWithTrackSelection({ audioIndex: String(index) });
        return;
      }
      await videoRef.current?.setAudioTrack?.(target.mpvId);
    },
    [stream?.mediaSource, replaceWithTrackSelection],
  );

  /** Resolves a Jellyfin subtitle index against the engine's real track list, by identity. */
  const applySubtitleSelection = useCallback(
    async (jellyfinSubtitleIndex: number) =>
      applyMpvSubtitleSelection(videoRef.current, {
        subtitleStreams: stream?.mediaSource?.MediaStreams?.filter(
          (s) => s.Type === "Subtitle",
        ),
        jellyfinSubtitleIndex,
        getExpectedExternalUrl: (s) =>
          getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }),
      }),
    [stream?.mediaSource, offline, api?.basePath],
  );

  const handleBitrateChange = useCallback(
    (bitrate: BitrateRequest | undefined) => {
      replaceWithTrackSelection({ bitrateValue: bitrate?.toString() ?? "" });
    },
    [replaceWithTrackSelection],
  );

  const subtitleStreams = useMemo(
    () =>
      stream?.mediaSource?.MediaStreams?.filter((s) => s.Type === "Subtitle") ??
      [],
    [stream?.mediaSource],
  );

  const handleSubtitleIndexChange = useCallback(
    async (index: number) => {
      // A local subtitle was added by file: only the index is tracked.
      if (isLocalSubtitleIndex(index)) {
        setCurrentSubtitleIndex(index);
        return;
      }
      const isTranscoding = Boolean(stream?.mediaSource?.TranscodingUrl);
      const target = subtitleStreams.find((s) => s.Index === index);
      const current = subtitleStreams.find(
        (s) => s.Index === currentSubtitleIndex,
      );
      // Burned-in subtitles are pixels: to one or away from one needs the server.
      if (
        isTranscoding &&
        ((target && isImageBasedSubtitle(target)) ||
          (current && isImageBasedSubtitle(current)))
      ) {
        replaceWithTrackSelection({ subtitleIndex: String(index) });
        return;
      }
      setCurrentSubtitleIndex(index);
      const result = await applySubtitleSelection(index);
      // Listed but not selectable here (burned in, never added): the server's job.
      if (result.kind === "notFound" || result.kind === "burnedIn") {
        replaceWithTrackSelection({ subtitleIndex: String(index) });
      }
    },
    [
      applySubtitleSelection,
      replaceWithTrackSelection,
      stream?.mediaSource,
      subtitleStreams,
      currentSubtitleIndex,
    ],
  );

  // The spoken language, for the automatic subtitle pick: with no pick yet,
  // the source's default.
  const currentAudioLanguage = useMemo(() => {
    const audioStreams =
      stream?.mediaSource?.MediaStreams?.filter((s) => s.Type === "Audio") ??
      [];
    if (audioStreams.length === 0) return undefined;
    const selected =
      currentAudioIndex !== undefined
        ? audioStreams.find((s) => s.Index === currentAudioIndex)
        : undefined;
    if (selected) return selected.Language;
    const defaultIndex = stream?.mediaSource?.DefaultAudioStreamIndex;
    return (
      audioStreams.find((s) => s.Index === defaultIndex)?.Language ??
      audioStreams.find((s) => s.IsDefault)?.Language ??
      audioStreams[0]?.Language
    );
  }, [stream?.mediaSource, currentAudioIndex]);

  const { notice: autoSubtitleNotice, clearNotice: clearAutoSubtitleNotice } =
    useAutoSubtitlesOnMute({
      enabled: settings.subtitlesOnMute,
      allowStreamRestart: settings.subtitlesOnMuteAllowRestart,
      isMuted,
      tracksReady,
      isPipMode,
      itemId: item?.Id ?? undefined,
      currentSubtitleIndex,
      subtitleStreams,
      isTranscoding: Boolean(stream?.mediaSource?.TranscodingUrl),
      preferredLanguage:
        settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName,
      audioLanguage: currentAudioLanguage,
      onSelect: handleSubtitleIndexChange,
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

  /** TV: the next or previous episode, with the live track picks. */
  const goToAdjacentItem = useCallback(
    (target: BaseItemDto | null | undefined) => {
      if (!target || !settings) return;
      const {
        mediaSource,
        audioIndex: targetAudio,
        subtitleIndex: targetSubtitle,
      } = getDefaultPlaySettings(target, settings, {
        indexes: {
          subtitleIndex: currentSubtitleIndex,
          audioIndex: currentAudioIndex,
        },
        source: stream?.mediaSource ?? undefined,
        offline,
      });
      reopen({
        itemId: target.Id ?? "",
        audioIndex: targetAudio?.toString() ?? "",
        subtitleIndex: targetSubtitle?.toString() ?? "",
        mediaSourceId: mediaSource?.Id ?? "",
        bitrateValue: bitrateValue?.toString() ?? "",
        playbackPosition:
          getAdjacentStartTicks(
            target,
            mediaSource,
            offline,
            serverVersion,
          )?.toString() ?? "",
      });
    },
    [
      settings,
      currentSubtitleIndex,
      currentAudioIndex,
      stream?.mediaSource,
      bitrateValue,
      reopen,
      offline,
      serverVersion,
    ],
  );
  const goToPreviousItem = useCallback(
    () => goToAdjacentItem(previousItem),
    [goToAdjacentItem, previousItem],
  );
  const goToNextItem = useCallback(() => {
    if (!isPlaybackStopped) goToAdjacentItem(nextItem);
  }, [goToAdjacentItem, nextItem, isPlaybackStopped]);

  /** TV: a client-side downloaded subtitle. */
  const addSubtitleFile = useCallback(
    async (path: string) => {
      // The live index is this file's own local index, set before the add:
      // the onTracksReady re-apply resolves it to notFound and leaves it.
      const locals = itemId ? getSubtitlesForItem(itemId) : [];
      const pos = locals.findIndex((s) => s.filePath === path);
      setCurrentSubtitleIndex(localSubtitleIndex(Math.max(pos, 0)));
      await videoRef.current?.addSubtitleFile?.(path, true);
    },
    [itemId],
  );

  /** TV: a new negotiation after a server-side subtitle download. */
  const handleRefreshSubtitleTracks = useCallback(async (): Promise<
    MediaStream[]
  > => {
    if (!refetchStreamRef.current) return [];
    setTracksReady(false);
    const newStream = await refetchStreamRef.current();
    // A modal can call it after the player has gone.
    if (!isMounted || !newStream) return [];
    setStream(newStream);
    return (
      newStream.mediaSource?.MediaStreams?.filter(
        (s) => s.Type === "Subtitle",
      ) ?? []
    );
  }, [isMounted]);

  // After the tracks are listed: on load is too early for ASS overrides on Android.
  useEffect(() => {
    if (!tracksReady || !videoRef.current) return;
    const videoStream = stream?.mediaSource?.MediaStreams?.find(
      (mediaStream) => mediaStream.Type === "Video",
    );
    const effectiveMarginY =
      settings.subtitleMarginY === undefined
        ? undefined
        : getEffectiveSubtitleMarginY(settings.subtitleMarginY);
    const effectiveScale = getEffectiveSubtitleScale(
      settings.subtitleSize,
      videoStream?.Width,
      videoStream?.Height,
      windowWidth * PixelRatio.get(),
      windowHeight * PixelRatio.get(),
      getActivePlayerType(settings),
    );
    void applySubtitleStyle(
      videoRef.current,
      buildSubtitleStyle(settings, {
        scale: effectiveScale,
        marginY: effectiveMarginY,
      }),
    ).catch((error: unknown) => {
      console.error("Failed to apply subtitle settings:", error);
    });
  }, [tracksReady, settings, stream?.mediaSource, windowWidth, windowHeight]);

  useEffect(() => {
    if (!isVideoLoaded || !videoRef.current) return;
    if (initialPlaybackSpeed !== 1.0) {
      setCurrentPlaybackSpeed(initialPlaybackSpeed);
      void videoRef.current?.setSpeed?.(initialPlaybackSpeed);
    }
  }, [isVideoLoaded, initialPlaybackSpeed]);

  // TV: the downloaded subtitles join the track list, unselected.
  useEffect(() => {
    if (!Platform.isTV || !isVideoLoaded || !videoRef.current || !itemId)
      return;
    const preloadLocalSubtitles = async () => {
      for (const sub of getSubtitlesForItem(itemId)) {
        // The cache may have been cleared.
        if (!new File(sub.filePath).exists) continue;
        await videoRef.current?.addSubtitleFile?.(sub.filePath, false);
      }
    };
    preloadLocalSubtitles();
  }, [isVideoLoaded, itemId]);

  if (itemStatus.isError || streamStatus.isError) {
    return (
      <View className='w-screen h-screen flex flex-col items-center justify-center bg-black'>
        <Text className='text-white'>{t("player.error")}</Text>
      </View>
    );
  }
  if (itemStatus.isLoading || streamStatus.isLoading || !item || !stream) {
    return (
      <View className='w-screen h-screen flex flex-col items-center justify-center bg-black'>
        <Loader />
      </View>
    );
  }

  const sharedControls = {
    mediaSource: stream.mediaSource,
    item,
    togglePlay,
    isPlaying,
    isSeeking,
    progress,
    cacheProgress,
    isBuffering,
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
        item={item}
        mediaSource={stream.mediaSource}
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
                // Not on TV: the remote's keys go to JS there, and an active
                // session took Play/Pause again and undid the toggle.
                backgroundPlayback={!Platform.isTV}
                sessionSkipSeconds={sessionSkipSeconds}
                liveStream={
                  item.Type === "Program" || item.Type === "TvChannel"
                }
                onProgress={onProgress}
                onPlaybackStateChange={onPlaybackStateChanged}
                onPictureInPictureChange={onPictureInPictureChange}
                onLoad={() => {
                  perfStep("player.firstFrame", "load");
                  setIsVideoLoaded(true);
                }}
                onError={(e: { nativeEvent: MpvOnErrorEventPayload }) => {
                  console.error("Video Error:", e.nativeEvent);
                  Alert.alert(
                    t("player.error"),
                    t("player.an_error_occurred_while_playing_the_video"),
                  );
                  writeErrorLog(
                    "Video playback error",
                    e.nativeEvent?.error ?? e.nativeEvent,
                  );
                }}
                onTracksReady={() => {
                  setTracksReady(true);
                  // The first moment a native handle exists for an early mute.
                  reapplyPlayerMute();
                  // Fires again after each sidecar add; the last fire sees
                  // every track.
                  void applySubtitleSelection(currentSubtitleIndex);
                }}
              />
              <AutoSubtitleNotice
                notice={autoSubtitleNotice}
                onDismiss={clearAutoSubtitleNotice}
              />
              {!hasPlaybackStarted && (
                <View style={fullScreen}>
                  <Loader />
                </View>
              )}
            </View>
            {isMounted &&
              !isPipMode &&
              (Platform.isTV ? (
                <TVControls
                  {...sharedControls}
                  audioIndex={currentAudioIndex}
                  subtitleIndex={currentSubtitleIndex}
                  onAudioIndexChange={handleAudioIndexChange}
                  onSubtitleIndexChange={handleSubtitleIndexChange}
                  onBitrateChange={handleBitrateChange}
                  isMuted={isMuted}
                  onToggleMute={toggleMute}
                  previousItem={previousItem}
                  nextItem={nextItem}
                  goToPreviousItem={goToPreviousItem}
                  goToNextItem={goToNextItem}
                  onRefreshSubtitleTracks={handleRefreshSubtitleTracks}
                  addSubtitleFile={addSubtitleFile}
                />
              ) : (
                <Controls
                  {...sharedControls}
                  startPictureInPicture={startPictureInPicture}
                  enableTrickplay={true}
                  aspectRatio='default'
                  isZoomedToFill={isZoomedToFill}
                  onZoomToggle={handleZoomToggle}
                  api={api}
                  playbackSpeed={currentPlaybackSpeed}
                  setPlaybackSpeed={handleSetPlaybackSpeed}
                  onHoldSpeedStart={handleHoldSpeedStart}
                  onHoldSpeedEnd={handleHoldSpeedEnd}
                />
              ))}
          </View>
        </VideoProvider>
      </PlayerProvider>
    </OfflineModeProvider>
  );
}
