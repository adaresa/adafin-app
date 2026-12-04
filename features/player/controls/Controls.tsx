import { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { useKeyEventListener } from "expo-key-event";
import { useLocalSearchParams } from "expo-router";
import {
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { adjacentItemRoute } from "@/features/player/adjacentItemRoute";
import ContinueWatchingOverlay from "@/features/player/controls/ContinueWatchingOverlay";
import { resolveStartTicks } from "@/features/player/sessionPosition";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useTrickplay } from "@/hooks/useTrickplay";
import type { TechnicalInfo } from "@/modules/mpv-player";
import { useDownload } from "@/providers/DownloadProvider";
import { DownloadedItem } from "@/providers/Downloads/types";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSettings } from "@/utils/atoms/settings";
import { hasChapterMarkers } from "@/utils/chapters";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import { SEGMENT_SKIP_KEY, useSegments } from "@/utils/segments";
import {
  decideStillWatchingOnce,
  isStillWatchingDueAtEnd,
  markStillWatchingInput,
  peekStillWatchingDecision,
  previewStillWatchingDecision,
  recordStillWatchingAutoplay,
  releaseStillWatchingDecision,
  resetStillWatchingSession,
} from "@/utils/stillWatching";
import { ticksToMs } from "@/utils/time";
import { BottomControls } from "./BottomControls";
import { CenterControls } from "./CenterControls";
import { CONTROLS_CONSTANTS } from "./constants";
import { usePlayerContext } from "./contexts/PlayerContext";
import { AndroidSubtitleScaleOverlay } from "./dropdown/DropdownView";
import { EpisodeList } from "./EpisodeList";
import { GestureOverlay } from "./GestureOverlay";
import { HeaderControls } from "./HeaderControls";
import { useChapterNavigation } from "./hooks/useChapterNavigation";
import { useRemoteControl } from "./hooks/useRemoteControl";
import { useVideoNavigation } from "./hooks/useVideoNavigation";
import { useVideoSlider } from "./hooks/useVideoSlider";
import { useVideoTime } from "./hooks/useVideoTime";
import { SegmentSkippedNotice } from "./SegmentSkippedNotice";
import { SkipSegmentOverlay } from "./SkipSegmentOverlay";
import { TechnicalInfoOverlay } from "./TechnicalInfoOverlay";
import { useControlsTimeout } from "./useControlsTimeout";
import { PlaybackSpeedScope } from "./utils/playback-speed-settings";
import { type AspectRatio } from "./VideoScalingModeSelector";

interface Props {
  item: BaseItemDto;
  isPlaying: boolean;
  isSeeking: SharedValue<boolean>;
  cacheProgress: SharedValue<number>;
  progress: SharedValue<number>;
  isBuffering: boolean;
  showControls: boolean;
  enableTrickplay?: boolean;
  togglePlay: () => void;
  setShowControls: (shown: boolean) => void;
  mediaSource?: MediaSourceInfo | null;
  seek: (ticks: number) => void;
  startPictureInPicture?: () => Promise<void>;
  play: () => void;
  pause: () => void;
  aspectRatio?: AspectRatio;
  isZoomedToFill?: boolean;
  onZoomToggle?: () => void;
  api?: Api | null;
  downloadedFiles?: DownloadedItem[];
  playbackSpeed?: number;
  setPlaybackSpeed?: (speed: number, scope: PlaybackSpeedScope) => void;
  subtitleDelay?: number;
  onSubtitleDelayChange?: (seconds: number) => void;
  onHoldSpeedStart?: () => void;
  onHoldSpeedEnd?: () => void;
  showTechnicalInfo?: boolean;
  onToggleTechnicalInfo?: () => void;
  getTechnicalInfo?: () => Promise<TechnicalInfo>;
  playMethod?: "DirectPlay" | "DirectStream" | "Transcode";
  transcodeReasons?: string[];
}

const CONTROLS_ANIMATION_CONFIG = {
  duration: 300,
  easing: Easing.out(Easing.quad),
};

// GestureOverlay's scrim dims with the same duration.
const HOLD_SPEED_DIM_CONFIG = {
  duration: CONTROLS_CONSTANTS.HOLD_SPEED_DIM_DURATION,
  easing: Easing.out(Easing.quad),
};

export const Controls: FC<Props> = ({
  item,
  seek,
  startPictureInPicture,
  play,
  pause,
  togglePlay,
  isPlaying,
  isSeeking,
  progress,
  isBuffering,
  cacheProgress,
  showControls,
  setShowControls,
  mediaSource,
  aspectRatio = "default",
  isZoomedToFill = false,
  onZoomToggle,
  api = null,
  downloadedFiles = undefined,
  playbackSpeed = 1.0,
  setPlaybackSpeed,
  subtitleDelay = 0,
  onSubtitleDelayChange,
  onHoldSpeedStart,
  onHoldSpeedEnd,
  showTechnicalInfo = false,
  onToggleTechnicalInfo,
  getTechnicalInfo,
  playMethod,
  transcodeReasons,
}) => {
  const offline = useOfflineMode();
  const { downloadedItem } = usePlayerContext();
  const { getDownloadedItemById } = useDownload();
  const { settings } = useSettings();
  // For where a matched alternate version starts. Cached will do: a server
  // does not go back a major version.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  const router = useRouter();
  const lightHapticFeedback = useHaptic("light");

  const [episodeView, setEpisodeView] = useState(false);
  const [showAudioSlider, setShowAudioSlider] = useState(false);
  const [showSubtitleScale, setShowSubtitleScale] = useState(false);
  // The prompt waits for the end: it never covers a video still playing.
  const [stillWatchingVisible, setStillWatchingVisible] = useState(false);

  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const { previousItem, nextItem } = usePlaybackManager({
    item,
    isOffline: offline,
  });

  const {
    trickPlayUrl,
    calculateTrickplayUrl,
    trickplayInfo,
    prefetchAllTrickplayImages,
  } = useTrickplay(item, mediaSource?.Id);

  const min = useSharedValue(0);
  // The playing version's runtime: seek limit, remaining time, countdown.
  const maxMs = ticksToMs(getPlayingRunTimeTicks(item, mediaSource));
  const max = useSharedValue(maxMs);

  const controlsOpacity = useSharedValue(showControls ? 1 : 0);
  const headerTranslateY = useSharedValue(showControls ? 0 : -50);
  const bottomTranslateY = useSharedValue(showControls ? 0 : 50);

  useEffect(() => {
    prefetchAllTrickplayImages();
  }, [prefetchAllTrickplayImages]);

  useEffect(() => {
    controlsOpacity.value = withTiming(
      showControls ? 1 : 0,
      CONTROLS_ANIMATION_CONFIG,
    );
    headerTranslateY.value = withTiming(
      showControls ? 0 : -10,
      CONTROLS_ANIMATION_CONFIG,
    );
    bottomTranslateY.value = withTiming(
      showControls ? 0 : 10,
      CONTROLS_ANIMATION_CONFIG,
    );
  }, [showControls, controlsOpacity, headerTranslateY, bottomTranslateY]);

  // Dimmed while a speed boost is held, so the video stays readable.
  const handleHoldSpeedStart = useCallback(() => {
    if (showControls) {
      controlsOpacity.value = withTiming(
        CONTROLS_CONSTANTS.HOLD_SPEED_DIM_OPACITY,
        HOLD_SPEED_DIM_CONFIG,
      );
    }
    onHoldSpeedStart?.();
  }, [showControls, controlsOpacity, onHoldSpeedStart]);

  const handleHoldSpeedEnd = useCallback(() => {
    if (showControls) {
      controlsOpacity.value = withTiming(1, HOLD_SPEED_DIM_CONFIG);
    }
    onHoldSpeedEnd?.();
  }, [showControls, controlsOpacity, onHoldSpeedEnd]);

  // Overlays sit inside the frame, not in the letterbox bars.
  const videoTopOffset = useMemo(() => {
    if (isZoomedToFill) return 0;
    const videoStream = mediaSource?.MediaStreams?.find(
      (s) => s.Type === "Video",
    );
    if (!videoStream?.Width || !videoStream?.Height) return 0;
    const videoAspect = videoStream.Width / videoStream.Height;
    const screenAspect = windowWidth / windowHeight;
    if (screenAspect >= videoAspect) return 0;
    return (windowHeight - windowWidth / videoAspect) / 2;
  }, [isZoomedToFill, mediaSource, windowWidth, windowHeight]);

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    transform: [{ translateY: headerTranslateY.value }],
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  }));

  const centerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 5,
  }));

  const bottomAnimatedStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    transform: [{ translateY: bottomTranslateY.value }],
    position: "absolute" as const,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  }));

  useEffect(() => {
    if (item) {
      // Where the player starts, not the item's resume point: that is the
      // primary version's, and can lie past the end of a shorter cut.
      progress.value = ticksToMs(
        resolveStartTicks(
          playbackPositionRef.current,
          item.UserData?.PlaybackPositionTicks,
        ),
      );
    }
  }, [item, progress]);

  useEffect(() => {
    max.value = maxMs;
  }, [maxMs, max]);

  const {
    handleSeekBackward,
    handleSeekForward,
    handleSkipBackward,
    handleSkipForward,
  } = useVideoNavigation({
    progress,
    isPlaying,
    seek,
    play,
  });

  useKeyEventListener((e) => {
    if (e?.eventType !== "press") return;
    markStillWatchingInput();
    // Nothing may resume playback under the prompt but its own answer.
    if (episodeView || showAudioSlider || stillWatchingVisible) return;
    const key = e.key;

    if (key === " " || key === "Spacebar" || key === "Space") {
      togglePlay();
    } else if (!Platform.isTV && key === "ArrowLeft") {
      // Not on TV: the remote's arrows move the focus.
      handleSkipBackward();
    } else if (!Platform.isTV && key === "ArrowRight") {
      handleSkipForward();
    }
  });

  const { currentTime, remainingTime } = useVideoTime({
    progress,
    max,
    isSeeking,
  });

  const {
    hasChapters,
    hasPreviousChapter,
    hasNextChapter,
    goToPreviousChapter,
    goToNextChapter,
  } = useChapterNavigation({
    chapters: item.Chapters,
    progress,
    maxMs,
    seek,
  });

  const toggleControls = useCallback(() => {
    if (showControls) {
      setShowAudioSlider(false);
      setShowControls(false);
    } else {
      setShowControls(true);
    }
  }, [showControls, setShowControls]);

  const {
    remoteScrubProgress,
    isRemoteScrubbing,
    showRemoteBubble,
    isSliding: isRemoteSliding,
    time: remoteTime,
  } = useRemoteControl({
    progress,
    min,
    max,
    showControls,
    isPlaying,
    seek,
    play,
    togglePlay,
    toggleControls,
    calculateTrickplayUrl,
    handleSeekForward,
    handleSeekBackward,
  });

  const {
    isSliding,
    time,
    handleSliderStart,
    handleTouchStart,
    handleTouchEnd,
    handleSliderComplete,
    handleSliderChange,
    seekTo,
  } = useVideoSlider({
    progress,
    isSeeking,
    isPlaying,
    seek,
    play,
    pause,
    calculateTrickplayUrl,
    showControls,
  });

  const effectiveProgress = useSharedValue(0);

  // The scrub position while scrubbing, else progress in steps of a second.
  useAnimatedReaction(
    () => ({
      isScrubbing: isRemoteScrubbing.value,
      scrub: remoteScrubProgress.value,
      actual: progress.value,
    }),
    (current, previous) => {
      if (
        current.isScrubbing !== previous?.isScrubbing ||
        current.isScrubbing
      ) {
        effectiveProgress.value =
          current.isScrubbing && current.scrub != null
            ? current.scrub
            : current.actual;
      } else {
        const progressUnit = CONTROLS_CONSTANTS.PROGRESS_UNIT_MS;
        const progressDiff = Math.abs(current.actual - effectiveProgress.value);
        if (progressDiff >= progressUnit) {
          effectiveProgress.value = current.actual;
        }
      }
    },
    [],
  );

  const { playbackPosition, bitrateValue, subtitleIndex, audioIndex } =
    useLocalSearchParams<{
      playbackPosition: string;
      bitrateValue: string;
      audioIndex: string;
      subtitleIndex: string;
    }>();
  // Read when the item changes only: the player rewrites the param as it goes.
  const playbackPositionRef = useRef(playbackPosition);
  playbackPositionRef.current = playbackPosition;

  const { data: segments } = useSegments(
    item.Id ?? "",
    offline,
    downloadedFiles,
    api,
  );

  const {
    activeSegment,
    skipActiveSegment: onSkipSegment,
    showSkipButton: showSkipSegmentButton,
    isOutroActive: showSkipOutroButton,
    skipOutro: onSkipOutro,
    hasContentAfterCredits,
    skippedNotice,
  } = useMediaSegments({
    segments,
    currentTime,
    maxMs,
    seek,
    play,
    isPlaying,
    isBuffering,
  });

  const { t } = useTranslation();
  const skipSegmentButtonText = t(
    SEGMENT_SKIP_KEY[activeSegment?.type ?? "Intro"],
  );
  const skipOutroButtonText = t(SEGMENT_SKIP_KEY.Outro);

  // BottomControls' bookmark icon gate: the skip overlay shifts only for it.
  const showsChapterIcon = useMemo(
    () => hasChapterMarkers(item.Chapters, maxMs),
    [item.Chapters, maxMs],
  );

  const autoPlayWanted = !!nextItem && settings.autoPlayNextEpisode !== false;
  const inCountdownWindow = remainingTime < NEXT_EPISODE_COUNTDOWN_MS;

  // "Still watching?" at the end instead of autoplay, as the native player
  // does. Armed only by a tick from mid-playback of this episode: right after
  // an autoplay the times still hold the outgoing episode's.
  const stillWatchingArmedRef = useRef(false);
  // Decided once per window and kept with the session (a remount keeps it),
  // so time passing cannot swap the end-of-episode buttons around.
  const isDueNow = () =>
    isStillWatchingDueAtEnd({
      preset: settings.stillWatchingPreset,
      remainingMs: remainingTime,
      playbackRate: playbackSpeed,
      tracksInput: true,
    });
  const inDecisionWindow = showSkipOutroButton || inCountdownWindow;
  // Unarmed, a decision taken before a remount still holds the countdown
  // back, but nothing is decided on the 0/0 placeholder values.
  const stillWatchingArmed = stillWatchingArmedRef.current;
  // Only read in render (it may be thrown away); the effect below takes it.
  const stillWatchingDue =
    !inDecisionWindow || !item.Id
      ? false
      : stillWatchingArmed
        ? previewStillWatchingDecision(item.Id, isDueNow)
        : (peekStillWatchingDecision(item.Id) ?? false);
  const stillWatchingRequired = autoPlayWanted && stillWatchingDue;

  // After every render, on purpose: the window, the arming and the inputs
  // that can make a "due" decision stale all move between two of them.
  useEffect(() => {
    if (!stillWatchingArmed || !item.Id) return;
    if (inDecisionWindow) {
      decideStillWatchingOnce(item.Id, isDueNow);
    } else {
      // Leaving the window (a seek back) lets go, so the end is judged again.
      releaseStillWatchingDecision(item.Id);
    }
  });

  // Skip Credits yields to the countdown only when it can show. A shown
  // prompt keeps it away even once a touch made the prompt no longer due.
  const willShowNextEpisode =
    autoPlayWanted && !stillWatchingRequired && !stillWatchingVisible;

  // Credits metadata can be wrong: this path never advances on its own.
  const showNextEpisodeFromCredits =
    willShowNextEpisode && showSkipOutroButton && !hasContentAfterCredits;

  const showNextEpisodeFromRemainingTime =
    willShowNextEpisode && inCountdownWindow;

  const showNextEpisode =
    showNextEpisodeFromCredits || showNextEpisodeFromRemainingTime;
  // Not taken away by a pause: the remaining time stops too.
  const autoAdvanceNextEpisode = showNextEpisodeFromRemainingTime;

  useEffect(() => {
    stillWatchingArmedRef.current = false;
    setStillWatchingVisible(false);
  }, [item.Id]);

  useEffect(() => {
    if (stillWatchingVisible || maxMs <= 0) {
      return;
    }
    if (
      currentTime > 0 &&
      remainingTime > CONTROLS_CONSTANTS.STILL_WATCHING_EOF_WINDOW_MS
    ) {
      stillWatchingArmedRef.current = true;
      return;
    }
    if (
      stillWatchingRequired &&
      // Or a real tick after a remount in the last moments, where arming cannot happen.
      (stillWatchingArmedRef.current ||
        (currentTime > 0 &&
          !!item.Id &&
          peekStillWatchingDecision(item.Id) === true)) &&
      remainingTime <= CONTROLS_CONSTANTS.STILL_WATCHING_EOF_WINDOW_MS
    ) {
      setStillWatchingVisible(true);
      pause();
    }
  }, [
    stillWatchingVisible,
    stillWatchingRequired,
    maxMs,
    currentTime,
    remainingTime,
    pause,
    item.Id,
  ]);

  const goToItemCommon = useCallback(
    (item: BaseItemDto) => {
      if (!item || !settings) {
        return;
      }
      stillWatchingArmedRef.current = false;
      lightHapticFeedback();
      // setParams, not replace: a remount makes a new MPV view, which crashes
      // with "mp_initialize already initialized".
      router.setParams(
        adjacentItemRoute({
          item,
          settings,
          route: { audioIndex, subtitleIndex, bitrateValue },
          offline,
          playing: { mediaSource, downloaded: downloadedItem?.userData },
          nextDownload:
            offline && item.Id ? getDownloadedItemById(item.Id) : undefined,
          serverVersion,
        }),
      );
    },
    [
      settings,
      subtitleIndex,
      audioIndex,
      downloadedItem,
      getDownloadedItemById,
      mediaSource,
      bitrateValue,
      router,
      offline,
      serverVersion,
    ],
  );

  // Any navigation the viewer picks is a play they started themselves: a new
  // session, as in jellyfin-web. Autoplay goes through goToItemCommon alone.
  const goToItemByUser = useCallback(
    (target: BaseItemDto) => {
      resetStillWatchingSession();
      goToItemCommon(target);
    },
    [goToItemCommon],
  );

  const goToPreviousItem = useCallback(() => {
    if (!previousItem) {
      return;
    }
    goToItemByUser(previousItem);
  }, [previousItem, goToItemByUser]);

  const goToNextItem = useCallback(
    ({ isAutoPlay }: { isAutoPlay?: boolean }) => {
      if (!nextItem) {
        return;
      }

      // "Continue watching" is a deliberate advance too.
      if (!isAutoPlay) {
        goToItemByUser(nextItem);
        return;
      }

      // A due or unanswered prompt holds autoplay, whoever asks for it.
      if (stillWatchingRequired || stillWatchingVisible) return;
      recordStillWatchingAutoplay();
      goToItemCommon(nextItem);
    },
    [
      nextItem,
      goToItemCommon,
      goToItemByUser,
      stillWatchingRequired,
      stillWatchingVisible,
    ],
  );

  const handleNextEpisodeAutoPlay = useCallback(() => {
    goToNextItem({ isAutoPlay: true });
  }, [goToNextItem]);

  const handleNextEpisodeManual = useCallback(() => {
    goToNextItem({ isAutoPlay: false });
  }, [goToNextItem]);

  const hideControls = useCallback(() => {
    setShowControls(false);
    setShowAudioSlider(false);
  }, [setShowControls]);
  const openSubtitleScale = useCallback(() => setShowSubtitleScale(true), []);
  const closeSubtitleScale = useCallback(() => setShowSubtitleScale(false), []);

  const { handleControlsInteraction } = useControlsTimeout({
    showControls,
    isSliding: isSliding || isRemoteSliding,
    episodeView,
    onHideControls: hideControls,
    timeout: CONTROLS_CONSTANTS.TIMEOUT,
    disabled: true,
  });

  const switchOnEpisodeMode = useCallback(() => {
    setEpisodeView(true);
    if (isPlaying) {
      togglePlay();
    }
  }, [isPlaying, togglePlay]);

  return (
    <View
      style={styles.controlsContainer}
      pointerEvents='box-none'
      // Any touch counts as still watching; false leaves it to the child.
      onStartShouldSetResponderCapture={() => {
        markStillWatchingInput();
        return false;
      }}
    >
      {episodeView ? (
        <EpisodeList
          item={item}
          close={() => setEpisodeView(false)}
          goToItem={goToItemByUser}
        />
      ) : (
        <>
          <GestureOverlay
            showControls={showControls}
            onToggleControls={toggleControls}
            onSkipForward={handleSkipForward}
            onSkipBackward={handleSkipBackward}
            onHoldSpeedStart={handleHoldSpeedStart}
            onHoldSpeedEnd={handleHoldSpeedEnd}
            isPlaying={isPlaying}
            videoTopOffset={videoTopOffset}
          />
          {Platform.OS === "android" && (
            <AndroidSubtitleScaleOverlay
              visible={showSubtitleScale}
              onClose={closeSubtitleScale}
              onBackgroundPress={hideControls}
            />
          )}
          {/* Outside the animated views, so it stays visible. */}
          {getTechnicalInfo && (
            <TechnicalInfoOverlay
              showControls={showControls}
              visible={showTechnicalInfo}
              getTechnicalInfo={getTechnicalInfo}
              playMethod={playMethod}
              transcodeReasons={transcodeReasons}
              mediaSource={mediaSource}
              item={item}
            />
          )}
          <Animated.View
            style={headerAnimatedStyle}
            pointerEvents={showControls ? "auto" : "none"}
          >
            <HeaderControls
              item={item}
              showControls={showControls}
              startPictureInPicture={startPictureInPicture}
              switchOnEpisodeMode={switchOnEpisodeMode}
              goToPreviousItem={goToPreviousItem}
              goToNextItem={goToNextItem}
              previousItem={previousItem}
              nextItem={nextItem}
              aspectRatio={aspectRatio}
              isZoomedToFill={isZoomedToFill}
              onZoomToggle={onZoomToggle}
              playbackSpeed={playbackSpeed}
              setPlaybackSpeed={setPlaybackSpeed}
              subtitleDelay={subtitleDelay}
              onSubtitleDelayChange={onSubtitleDelayChange}
              showTechnicalInfo={showTechnicalInfo}
              onToggleTechnicalInfo={onToggleTechnicalInfo}
              onOpenSubtitleScale={openSubtitleScale}
            />
          </Animated.View>
          <Animated.View
            style={centerAnimatedStyle}
            pointerEvents={showControls ? "box-none" : "none"}
          >
            <CenterControls
              showControls={showControls}
              isPlaying={isPlaying}
              isBuffering={isBuffering}
              showAudioSlider={showAudioSlider}
              setShowAudioSlider={setShowAudioSlider}
              togglePlay={togglePlay}
              handleSkipBackward={handleSkipBackward}
              handleSkipForward={handleSkipForward}
              hasChapters={hasChapters}
              hasPreviousChapter={hasPreviousChapter}
              hasNextChapter={hasNextChapter}
              goToPreviousChapter={goToPreviousChapter}
              goToNextChapter={goToNextChapter}
            />
          </Animated.View>
          <Animated.View
            style={bottomAnimatedStyle}
            pointerEvents={showControls ? "auto" : "none"}
          >
            <BottomControls
              item={item}
              chapters={item.Chapters}
              durationMs={maxMs}
              showControls={showControls}
              isSliding={isSliding}
              showRemoteBubble={showRemoteBubble}
              currentTime={currentTime}
              remainingTime={remainingTime}
              handleControlsInteraction={handleControlsInteraction}
              min={min}
              max={max}
              effectiveProgress={effectiveProgress}
              cacheProgress={cacheProgress}
              handleSliderStart={handleSliderStart}
              handleSliderComplete={handleSliderComplete}
              handleSliderChange={handleSliderChange}
              handleTouchStart={handleTouchStart}
              handleTouchEnd={handleTouchEnd}
              seekTo={seekTo}
              trickPlayUrl={trickPlayUrl}
              trickplayInfo={trickplayInfo}
              time={isSliding || showRemoteBubble ? time : remoteTime}
            />
          </Animated.View>
          {/* Skip Intro / Skip Credits float independently of the controls so
              they're visible (and tappable) without summoning the controls. */}
          <SkipSegmentOverlay
            showSkipButton={showSkipSegmentButton}
            skipButtonText={skipSegmentButtonText}
            showSkipCreditButton={showSkipOutroButton}
            skipCreditButtonText={skipOutroButtonText}
            hasContentAfterCredits={hasContentAfterCredits}
            willShowNextEpisode={willShowNextEpisode}
            showNextEpisode={showNextEpisode}
            autoAdvanceNextEpisode={autoAdvanceNextEpisode}
            remainingTime={remainingTime}
            isPlaying={isPlaying}
            itemId={item.Id}
            nextIsEpisode={nextItem?.Type === "Episode"}
            skipIntro={onSkipSegment}
            skipCredit={onSkipOutro}
            onNextEpisodeFinish={handleNextEpisodeAutoPlay}
            onNextEpisodePress={handleNextEpisodeManual}
            controlsVisible={showControls}
            hasChapters={showsChapterIcon}
          />
          <SegmentSkippedNotice segment={skippedNotice} />
        </>
      )}
      {stillWatchingVisible && (
        <ContinueWatchingOverlay goToNextItem={goToNextItem} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  controlsContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
