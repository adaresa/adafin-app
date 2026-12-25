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
import {
  ActivityIndicator,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { duration } from "@/design/motion";
import { layout } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { adjacentItemRoute } from "@/features/player/adjacentItemRoute";
import ContinueWatchingOverlay from "@/features/player/controls/ContinueWatchingOverlay";
import type { PlayerGroup } from "@/features/player/direct/useDirectPlayerSyncPlay";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import { useServerVersion } from "@/hooks/useServerVersion";
import type { TechnicalInfo } from "@/modules/mpv-player";
import { useDownload } from "@/providers/DownloadProvider";
import { DownloadedItem } from "@/providers/Downloads/types";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSettings } from "@/utils/atoms/settings";
import { SEGMENT_SKIP_KEY, useSegments } from "@/utils/segments";
import {
  markStillWatchingInput,
  recordStillWatchingAutoplay,
  resetStillWatchingSession,
} from "@/utils/stillWatching";
import AudioSlider from "./AudioSlider";
import { BottomControls } from "./BottomControls";
import BrightnessSlider from "./BrightnessSlider";
import { CenterControls, useSlowWait } from "./CenterControls";
import { CONTROLS_CONSTANTS, PLAYER_CHROME } from "./constants";
import { usePlayerContext } from "./contexts/PlayerContext";
import { EpisodeList } from "./EpisodeList";
import { GestureOverlay } from "./GestureOverlay";
import { useAutoHide } from "./hooks/useAutoHide";
import { useNextEpisodeOffer } from "./hooks/useNextEpisodeOffer";
import {
  usePlayerTimeline,
  usePlayingRuntime,
} from "./hooks/usePlayerTimeline";
import { useRaisedSubtitles } from "./hooks/useRaisedSubtitles";
import { useRemoteControl } from "./hooks/useRemoteControl";
import { useVideoNavigation } from "./hooks/useVideoNavigation";
import { useVideoSlider } from "./hooks/useVideoSlider";
import { useVideoTime } from "./hooks/useVideoTime";
import { inEpisodeList } from "./inEpisodeList";
import { LockedOverlay } from "./LockedOverlay";
import type { PlayerAction } from "./PlayerActions";
import { PlayerScrim } from "./PlayerScrim";
import { PlayerTopBar } from "./PlayerTopBar";
import { ChaptersPanel } from "./panels/ChaptersPanel";
import { GroupPanel } from "./panels/GroupPanel";
import { MorePanel, QualityPanel, SleepTimerPanel } from "./panels/MorePanel";
import { PlayerPanel } from "./panels/PlayerPanel";
import { TracksPanel } from "./panels/TracksPanel";
import { SegmentSkippedNotice } from "./SegmentSkippedNotice";
import { SkipSegmentOverlay } from "./SkipSegmentOverlay";
import { TechnicalInfoOverlay } from "./TechnicalInfoOverlay";
import { PlaybackSpeedScope } from "./utils/playback-speed-settings";

interface Props {
  item: BaseItemDto;
  isPlaying: boolean;
  isSeeking: SharedValue<boolean>;
  cacheProgress: SharedValue<number>;
  progress: SharedValue<number>;
  isBuffering: boolean;
  showControls: boolean;
  togglePlay: () => void;
  /** `quiet`: nobody asked for it, so no haptic. */
  setShowControls: (shown: boolean, options?: { quiet?: boolean }) => void;
  /** The page holds it: these controls start afresh with each episode. */
  locked?: boolean;
  setLocked?: (locked: boolean) => void;
  mediaSource?: MediaSourceInfo | null;
  seek: (ticks: number) => void;
  startPictureInPicture?: () => Promise<void>;
  play: () => void;
  pause: () => void;
  isZoomedToFill?: boolean;
  onZoomToggle?: () => void;
  api?: Api | null;
  downloadedFiles?: DownloadedItem[];
  playbackSpeed?: number;
  setPlaybackSpeed?: (speed: number, scope: PlaybackSpeedScope) => void;
  onHoldSpeedStart?: () => void;
  onHoldSpeedEnd?: () => void;
  showTechnicalInfo?: boolean;
  onToggleTechnicalInfo?: () => void;
  getTechnicalInfo?: () => Promise<TechnicalInfo>;
  playMethod?: "DirectPlay" | "DirectStream" | "Transcode";
  transcodeReasons?: string[];
  /** Watching together: what is picked here plays for everybody. */
  group?: PlayerGroup | null;
}

type Panel =
  | "episodes"
  | "tracks"
  | "chapters"
  | "more"
  | "quality"
  | "sleep"
  | "group";

const PANEL_TITLE: Record<Panel, string> = {
  episodes: "player.episodes",
  tracks: "player.audio_and_subtitles",
  chapters: "chapters.title",
  more: "player.more",
  quality: "player.menu.quality",
  sleep: "player.sleep_timer",
  group: "syncplay.title",
};

/** How far the bars move as they come and go. */
const BAR_TRAVEL = 10;

const CONTROLS_ANIMATION_CONFIG = {
  duration: PLAYER_CHROME.FADE_MS,
  easing: Easing.out(Easing.quad),
};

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
  locked = false,
  setLocked,
  mediaSource,
  isZoomedToFill = false,
  onZoomToggle,
  api = null,
  downloadedFiles = undefined,
  playbackSpeed = 1.0,
  setPlaybackSpeed,
  onHoldSpeedStart,
  onHoldSpeedEnd,
  showTechnicalInfo = false,
  onToggleTechnicalInfo,
  getTechnicalInfo,
  playMethod,
  transcodeReasons,
  group = null,
}) => {
  const offline = useOfflineMode();
  const { downloadedItem } = usePlayerContext();
  const reduceMotion = useReduceMotion();
  const { getDownloadedItemById } = useDownload();
  const { settings } = useSettings();
  // Where a matched alternate version starts; cached, servers never downgrade.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  const router = useRouter();
  const lightHapticFeedback = useHaptic("light");

  const [panel, setPanel] = useState<Panel | null>(null);
  const [holdingSpeed, setHoldingSpeed] = useState(false);
  // The prompt waits for the end: it never covers a video still playing.
  const [stillWatchingVisible, setStillWatchingVisible] = useState(false);

  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const { previousItem, nextItem } = usePlaybackManager({
    item,
    isOffline: offline,
  });

  const { trickPlayUrl, calculateTrickplayUrl, trickplayInfo, maxMs, max } =
    usePlayingRuntime(item, mediaSource, {
      progress,
      playing: isPlaying && !isBuffering,
    });

  const wide = windowWidth > windowHeight;
  // A panel takes the controls' place.
  const controlsShown =
    showControls && !panel && !stillWatchingVisible && !locked;
  const [topHeight, setTopHeight] = useState(0);
  const [bottomHeight, setBottomHeight] = useState(0);
  const [skipCover, setSkipCover] = useState(0);
  const measureTop = useCallback(
    (event: LayoutChangeEvent) => setTopHeight(event.nativeEvent.layout.height),
    [],
  );
  const measureBottom = useCallback(
    (event: LayoutChangeEvent) =>
      setBottomHeight(event.nativeEvent.layout.height),
    [],
  );

  const controlsOpacity = useSharedValue(controlsShown ? 1 : 0);
  /** How far the bars are from their place, 0 to 1. */
  const barsAway = useSharedValue(controlsShown ? 0 : 1);
  /** 0 while scrubbing: only the scrubber and its preview stay. */
  const aside = useSharedValue(1);

  useEffect(() => {
    controlsOpacity.value = withTiming(
      controlsShown ? 1 : 0,
      CONTROLS_ANIMATION_CONFIG,
    );
    barsAway.value = withTiming(
      controlsShown || reduceMotion ? 0 : 1,
      CONTROLS_ANIMATION_CONFIG,
    );
  }, [controlsShown, reduceMotion, controlsOpacity, barsAway]);

  // Dimmed while a speed boost is held, so the video stays readable.
  const handleHoldSpeedStart = useCallback(() => {
    setHoldingSpeed(true);
    if (controlsShown) {
      controlsOpacity.value = withTiming(
        CONTROLS_CONSTANTS.HOLD_SPEED_DIM_OPACITY,
        HOLD_SPEED_DIM_CONFIG,
      );
    }
    onHoldSpeedStart?.();
  }, [controlsShown, controlsOpacity, onHoldSpeedStart]);

  const handleHoldSpeedEnd = useCallback(() => {
    setHoldingSpeed(false);
    if (controlsShown) {
      controlsOpacity.value = withTiming(1, HOLD_SPEED_DIM_CONFIG);
    }
    onHoldSpeedEnd?.();
  }, [controlsShown, controlsOpacity, onHoldSpeedEnd]);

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

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
  }));
  const topStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value * aside.value,
    transform: [{ translateY: -BAR_TRAVEL * barsAway.value }],
  }));
  const centerStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value * aside.value,
  }));
  const bottomStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    transform: [{ translateY: BAR_TRAVEL * barsAway.value }],
  }));
  const asideStyle = useAnimatedStyle(() => ({ opacity: aside.value }));

  const { playbackPosition, bitrateValue, subtitleIndex, audioIndex } =
    useLocalSearchParams<{
      playbackPosition: string;
      bitrateValue: string;
      audioIndex: string;
      subtitleIndex: string;
    }>();
  usePlayerTimeline({ item, progress, max, maxMs, playbackPosition });

  const { handleSkipBackward, handleSkipForward } = useVideoNavigation({
    progress,
    isPlaying,
    seek,
    play,
  });

  useKeyEventListener((e) => {
    if (e?.eventType !== "press") return;
    markStillWatchingInput();
    // Nothing may resume playback under the prompt but its own answer.
    if (panel || stillWatchingVisible || locked) return;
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

  const toggleControls = useCallback(() => {
    setShowControls(!showControls);
  }, [showControls, setShowControls]);

  useRemoteControl({ showControls, togglePlay });

  const {
    isSliding,
    scrubMs,
    handleSliderStart,
    handleSliderComplete,
    handleSliderCancel,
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
  });

  useEffect(() => {
    aside.value = withTiming(isSliding ? 0 : 1, { duration: duration.fast });
  }, [isSliding, aside]);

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
    // Each viewer's skip would move everybody.
    segments: group ? undefined : segments,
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

  const {
    willShowNextEpisode,
    showNextEpisode,
    autoAdvanceNextEpisode,
    declineNextEpisode,
    stillWatchingRequired,
    disarmStillWatching,
  } = useNextEpisodeOffer({
    item,
    // The group's queue brings the next one.
    nextItem: group ? undefined : nextItem,
    currentTime,
    remainingTime,
    maxMs,
    playbackSpeed,
    isOutroActive: showSkipOutroButton,
    hasContentAfterCredits,
    pause,
    stillWatchingVisible,
    setStillWatchingVisible,
  });

  const goToItemCommon = useCallback(
    (item: BaseItemDto) => {
      if (!item || !settings) {
        return;
      }
      disarmStillWatching();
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

  // A pick by the viewer is a new session; autoplay uses goToItemCommon alone.
  const goToItemByUser = useCallback(
    (target: BaseItemDto) => {
      resetStillWatchingSession();
      if (group) group.playItem(target);
      else goToItemCommon(target);
    },
    [goToItemCommon, group],
  );

  const goToNextItem = useCallback(
    ({ isAutoPlay }: { isAutoPlay?: boolean }) => {
      if (!nextItem) {
        return;
      }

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
    if (group) group.next();
    else goToNextItem({ isAutoPlay: false });
  }, [goToNextItem, group]);

  const keepControls = useAutoHide({
    active:
      controlsShown && isPlaying && !isBuffering && !isSliding && !holdingSpeed,
    timeout: CONTROLS_CONSTANTS.TIMEOUT,
    onHide: () => setShowControls(false, { quiet: true }),
  });

  // The chapter name's target is taller than its text: neither the shade nor
  // the subtitles need to clear the empty part above it.
  const chapterRow = maxMs > 0 && (item.Chapters?.length ?? 0) > 1;
  const textHeight = Math.max(
    0,
    bottomHeight - (chapterRow ? PLAYER_CHROME.CHAPTER_INSET : 0),
  );

  // Sideways, in the middle of what the bars leave rather than of the frame.
  const centerLift = wide
    ? Math.min(
        PLAYER_CHROME.CENTER_LIFT_MAX,
        Math.max(0, (textHeight - topHeight) / 2),
      )
    : 0;

  // A skip button is in the subtitles' way upright and beside them sideways, where only the next
  // episode's card reaches them; over the controls there is no room above it.
  const cardReaches = !wide || (showNextEpisode && !controlsShown);
  const covered = Math.max(
    controlsShown ? textHeight : 0,
    cardReaches ? skipCover : 0,
  );
  const subtitleGap = wide
    ? PLAYER_CHROME.SUBTITLE_GAP_WIDE
    : PLAYER_CHROME.SUBTITLE_GAP;
  const lifted = covered > 0 ? covered + subtitleGap : 0;
  useRaisedSubtitles({
    covered: lifted / windowHeight,
    room:
      wide && controlsShown
        ? 0.5 +
          (centerLift - PLAYER_CHROME.PLAY_TARGET / 2 - lifted) / windowHeight
        : undefined,
    hidden: isSliding,
  });

  // Held while the episodes are looked through, and only then let go again if
  // it was this that stopped it.
  const heldForEpisodesRef = useRef(false);
  const openEpisodes = useCallback(() => {
    heldForEpisodesRef.current = isPlaying;
    if (isPlaying) pause();
    setPanel("episodes");
  }, [isPlaying, pause]);
  const closePanel = useCallback(() => {
    if (heldForEpisodesRef.current) play();
    heldForEpisodesRef.current = false;
    setPanel(null);
  }, [play]);
  const lock = useCallback(() => {
    setPanel(null);
    setLocked?.(true);
  }, [setLocked]);
  const unlock = useCallback(() => {
    setLocked?.(false);
    setShowControls(true);
  }, [setLocked, setShowControls]);
  const leavePanelFor = useCallback(
    (target: BaseItemDto) => {
      heldForEpisodesRef.current = false;
      setPanel(null);
      goToItemByUser(target);
    },
    [goToItemByUser],
  );

  const actions = useMemo<PlayerAction[]>(() => {
    const list: PlayerAction[] = [];
    if (item.Type === "Episode") {
      list.push({
        key: "episodes",
        icon: "episodes",
        label: t("player.episodes"),
        onPress: openEpisodes,
      });
    }
    list.push({
      key: "tracks",
      icon: "subtitles",
      label: t("player.audio_and_subtitles"),
      onPress: () => setPanel("tracks"),
    });
    // A group's next one is its queue's, of whatever kind.
    const nextIsEpisode = !group && nextItem?.Type === "Episode";
    if (group ? group.hasNext : nextItem) {
      list.push({
        key: "next",
        icon: "nextItem",
        label: t(nextIsEpisode ? "player.next_episode" : "player.next_item"),
        onPress: handleNextEpisodeManual,
      });
    }
    list.push({
      key: "more",
      icon: "more",
      label: t("player.more"),
      onPress: () => setPanel("more"),
    });
    return list;
  }, [item.Type, nextItem, group, openEpisodes, handleNextEpisodeManual, t]);

  // Until the first tick both times are 0, whatever the video resumes at.
  const clockStarted = currentTime > 0 || remainingTime > 0;

  const waiting = useSlowWait(isBuffering);
  // Not reachable while away: a faded control is still there for a screen reader.
  const hidden = !controlsShown;
  const away = {
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden
      ? ("no-hide-descendants" as const)
      : ("auto" as const),
  };
  // iOS hides what is behind a modal view by itself, TalkBack does not.
  const behindPanel =
    panel || stillWatchingVisible || locked ? "no-hide-descendants" : "auto";
  const ofMore = panel === "quality" || panel === "sleep" || panel === "group";
  // A bar stands with the controls for a level that no swipe sets.
  const brightnessBar =
    !settings.hideBrightnessSlider && !settings.enableLeftSideBrightnessSwipe;
  const volumeBar =
    !settings.hideVolumeSlider && !settings.enableRightSideVolumeSwipe;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents='box-none'
      // Any touch counts as still watching; false leaves it to the child.
      onStartShouldSetResponderCapture={() => {
        markStillWatchingInput();
        keepControls();
        return false;
      }}
    >
      <Animated.View
        pointerEvents='none'
        style={[StyleSheet.absoluteFill, scrimStyle]}
      >
        <PlayerScrim topHeight={topHeight} bottomHeight={textHeight} />
      </Animated.View>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents='box-none'
        importantForAccessibility={behindPanel}
      >
        <GestureOverlay
          showControls={showControls}
          onToggleControls={toggleControls}
          onSkipForward={handleSkipForward}
          onSkipBackward={handleSkipBackward}
          onHoldSpeedStart={handleHoldSpeedStart}
          onHoldSpeedEnd={handleHoldSpeedEnd}
          isPlaying={isPlaying}
          videoTopOffset={controlsShown ? topHeight : videoTopOffset}
          coveredTop={controlsShown ? topHeight : 0}
          coveredBottom={controlsShown ? bottomHeight : 0}
        />
      </View>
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
          topOffset={controlsShown ? topHeight : 0}
        />
      )}
      {waiting && hidden && !panel && !stillWatchingVisible ? (
        <View style={styles.waiting} pointerEvents='none'>
          <ActivityIndicator size='large' color={tide.text} />
        </View>
      ) : null}
      <Animated.View
        style={[StyleSheet.absoluteFill, centerStyle]}
        pointerEvents={hidden || isSliding ? "none" : "box-none"}
        {...away}
      >
        <CenterControls
          isPlaying={isPlaying}
          isWaiting={waiting}
          togglePlay={togglePlay}
          handleSkipBackward={handleSkipBackward}
          handleSkipForward={handleSkipForward}
          lift={centerLift}
        />
        {brightnessBar ? (
          <View style={[styles.level, styles.left]} pointerEvents='box-none'>
            <BrightnessSlider />
          </View>
        ) : null}
        {volumeBar ? (
          <View style={[styles.level, styles.right]} pointerEvents='box-none'>
            <AudioSlider />
          </View>
        ) : null}
      </Animated.View>
      <Animated.View
        style={[styles.top, topStyle]}
        pointerEvents={hidden || isSliding ? "none" : "box-none"}
        onLayout={measureTop}
        {...away}
      >
        <PlayerTopBar
          item={item}
          groupStatus={group?.status}
          startPictureInPicture={startPictureInPicture}
        />
      </Animated.View>
      <Animated.View
        style={[styles.bottom, bottomStyle]}
        pointerEvents={hidden ? "none" : "box-none"}
        onLayout={measureBottom}
        {...away}
      >
        <BottomControls
          chapters={item.Chapters}
          durationMs={maxMs}
          isSliding={isSliding}
          scrubMs={scrubMs}
          currentTime={currentTime}
          remainingTime={remainingTime}
          clockStarted={clockStarted}
          wide={wide}
          actions={actions}
          max={max}
          progress={progress}
          cacheProgress={cacheProgress}
          handleSliderStart={handleSliderStart}
          handleSliderComplete={handleSliderComplete}
          handleSliderCancel={handleSliderCancel}
          handleSliderChange={handleSliderChange}
          seekTo={seekTo}
          onOpenChapters={() => setPanel("chapters")}
          trickPlayUrl={trickPlayUrl}
          trickplayInfo={trickplayInfo}
          asideStyle={asideStyle}
        />
      </Animated.View>
      {/* Outside the controls: tappable without summoning them. */}
      <SkipSegmentOverlay
        showSkipButton={
          showSkipSegmentButton && clockStarted && !isSliding && !locked
        }
        skipButtonText={skipSegmentButtonText}
        showSkipCreditButton={showSkipOutroButton && !isSliding && !locked}
        skipCreditButtonText={skipOutroButtonText}
        hasContentAfterCredits={hasContentAfterCredits}
        willShowNextEpisode={willShowNextEpisode}
        showNextEpisode={showNextEpisode}
        autoAdvanceNextEpisode={autoAdvanceNextEpisode}
        remainingTime={remainingTime}
        isPlaying={isPlaying}
        itemId={item.Id}
        nextItem={group ? undefined : nextItem}
        skipIntro={onSkipSegment}
        skipCredit={onSkipOutro}
        onNextEpisodeFinish={handleNextEpisodeAutoPlay}
        onNextEpisodePress={handleNextEpisodeManual}
        onNextEpisodeDecline={declineNextEpisode}
        controlsHeight={controlsShown ? bottomHeight : 0}
        onCoverChange={setSkipCover}
        importantForAccessibility={behindPanel}
      />
      <SegmentSkippedNotice
        segment={skippedNotice}
        topOffset={controlsShown ? topHeight : 0}
      />
      {panel ? (
        <PlayerPanel
          // A page of More takes the place of the page it was opened from.
          key={ofMore ? "more" : panel}
          title={t(PANEL_TITLE[panel])}
          side={wide ? "right" : "bottom"}
          roomy={panel === "tracks" || panel === "episodes"}
          onClose={closePanel}
          onBack={ofMore ? () => setPanel("more") : undefined}
        >
          {panel === "episodes" ? (
            <EpisodeList item={item} goToItem={leavePanelFor} />
          ) : panel === "tracks" ? (
            <TracksPanel columns={wide} />
          ) : panel === "chapters" ? (
            <ChaptersPanel
              chapters={item.Chapters}
              positionMs={currentTime}
              onSeek={(positionMs) => {
                seekTo(positionMs);
                closePanel();
              }}
            />
          ) : panel === "quality" ? (
            <QualityPanel />
          ) : panel === "sleep" ? (
            <SleepTimerPanel onDone={() => setPanel("more")} />
          ) : panel === "group" ? (
            <GroupPanel onDone={closePanel} />
          ) : (
            <MorePanel
              playbackSpeed={playbackSpeed}
              setPlaybackSpeed={setPlaybackSpeed}
              isZoomedToFill={isZoomedToFill}
              onZoomToggle={onZoomToggle}
              // Episodes has the ones of the same show.
              onPreviousItem={
                !group && previousItem && !inEpisodeList(item, previousItem)
                  ? () => leavePanelFor(previousItem)
                  : undefined
              }
              showTechnicalInfo={showTechnicalInfo}
              onToggleTechnicalInfo={
                settings.showTechnicalDetails
                  ? onToggleTechnicalInfo
                  : undefined
              }
              onOpenQuality={() => setPanel("quality")}
              onOpenSleepTimer={group ? undefined : () => setPanel("sleep")}
              onOpenGroup={group ? () => setPanel("group") : undefined}
              onLock={lock}
            />
          )}
        </PlayerPanel>
      ) : null}
      {locked && !stillWatchingVisible ? (
        <LockedOverlay onUnlock={unlock} />
      ) : null}
      {stillWatchingVisible && (
        <ContinueWatchingOverlay goToNextItem={goToNextItem} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 10 },
  waiting: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  level: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  left: { left: layout.screenMargin },
  right: { right: layout.screenMargin },
});
