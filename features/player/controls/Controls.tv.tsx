import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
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
  Pressable,
  StyleSheet,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import {
  TVControlButton,
  TVNextEpisodeCountdown,
  TVSkipSegmentCard,
} from "@/components/tv";
import { TVFocusableProgressBar } from "@/components/tv/TVFocusableProgressBar";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { resolveStartTicks } from "@/features/player/sessionPosition";
import useRouter from "@/hooks/useAppRouter";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import type { SegmentType } from "@/hooks/useSegmentSkipper";
import { useTrickplay } from "@/hooks/useTrickplay";
import type { TechnicalInfo } from "@/modules/mpv-player";
import type { DownloadedItem } from "@/providers/Downloads/types";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSettings } from "@/utils/atoms/settings";
import type { BitrateRequest } from "@/utils/bitrate";
import { episodeSubtitle } from "@/utils/episodeLabel";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import { useSegments } from "@/utils/segments";
import { ticksToMs } from "@/utils/time";
import { useChapterNavigation } from "./hooks/useChapterNavigation";
import { useRemoteControl } from "./hooks/useRemoteControl";
import { useVideoTime } from "./hooks/useVideoTime";
import { SegmentSkippedNotice } from "./SegmentSkippedNotice";
import { TechnicalInfoOverlay } from "./TechnicalInfoOverlay";
import {
  TVBottomInner,
  TVMinimalSeekBar,
  TVSeekBubble,
  TVTimeRow,
} from "./tv/TVMinimalSeekBar";
import { useRetryTVFocus } from "./tv/useRetryTVFocus";
import { useTVNextItem } from "./tv/useTVNextItem";
import { useTVSeek } from "./tv/useTVSeek";
import { useTVTrackMenus } from "./tv/useTVTrackMenus";
import { useControlsTimeout } from "./useControlsTimeout";

interface Props {
  item: BaseItemDto;
  isPlaying: boolean;
  isSeeking: SharedValue<boolean>;
  cacheProgress: SharedValue<number>;
  progress: SharedValue<number>;
  isBuffering?: boolean;
  showControls: boolean;
  togglePlay: () => void;
  setShowControls: (shown: boolean) => void;
  mediaSource?: MediaSourceInfo | null;
  seek: (ticks: number) => void;
  play: () => void;
  pause: () => void;
  audioIndex?: number;
  subtitleIndex?: number;
  onAudioIndexChange?: (index: number) => void;
  onSubtitleIndexChange?: (index: number) => void;
  onBitrateChange?: (bitrate: BitrateRequest | undefined) => void;
  /** Combined device-volume and player mute state. */
  isMuted?: boolean;
  /** Toggles the player's own mute; omit to hide the control. */
  onToggleMute?: () => void;
  previousItem?: BaseItemDto | null;
  nextItem?: BaseItemDto | null;
  goToPreviousItem?: () => void;
  goToNextItem?: () => void;
  onRefreshSubtitleTracks?: () => Promise<MediaStream[]>;
  addSubtitleFile?: (path: string) => void;
  subtitleDelay?: number;
  onSubtitleDelayChange?: (seconds: number) => void;
  showTechnicalInfo?: boolean;
  onToggleTechnicalInfo?: () => void;
  getTechnicalInfo?: () => Promise<TechnicalInfo>;
  playMethod?: "DirectPlay" | "DirectStream" | "Transcode";
  transcodeReasons?: string[];
  downloadedFiles?: DownloadedItem[];
}

const TV_AUTO_HIDE_TIMEOUT = 5000;

export const Controls: FC<Props> = ({
  item,
  seek,
  play: _play,
  pause: _pause,
  togglePlay,
  isPlaying,
  isSeeking,
  progress,
  cacheProgress,
  isBuffering,
  showControls,
  setShowControls,
  mediaSource,
  audioIndex,
  subtitleIndex,
  onAudioIndexChange,
  onSubtitleIndexChange,
  onBitrateChange,
  isMuted,
  onToggleMute,
  previousItem,
  nextItem: nextItemProp,
  goToPreviousItem,
  goToNextItem: goToNextItemProp,
  onRefreshSubtitleTracks,
  addSubtitleFile,
  subtitleDelay = 0,
  onSubtitleDelayChange,
  showTechnicalInfo,
  onToggleTechnicalInfo,
  getTechnicalInfo,
  playMethod,
  transcodeReasons,
  downloadedFiles,
}) => {
  const typography = useScaledTVTypography();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { t } = useTranslation();

  // The bottom block's padding taken off.
  const progressBarWidth = useMemo(
    () => windowWidth - Math.max(insets.left, 48) - Math.max(insets.right, 48),
    [windowWidth, insets.left, insets.right],
  );
  const api = useAtomValue(apiAtom);
  const { settings } = useSettings();
  const router = useRouter();
  const { playbackPosition, bitrateValue } = useLocalSearchParams<{
    playbackPosition: string;
    bitrateValue: string;
  }>();
  // Read when the item changes only: the player rewrites the param as it goes.
  const playbackPositionRef = useRef(playbackPosition);
  playbackPositionRef.current = playbackPosition;

  const { nextItem: internalNextItem } = usePlaybackManager({
    item,
    isOffline: false,
  });
  const nextItem = nextItemProp ?? internalNextItem;

  // Set when the controls show from an up/down press or a skip.
  const [focusPlayButton, setFocusPlayButton] = useState(false);
  const [isProgressBarFocused, setIsProgressBarFocused] = useState(false);
  const [playButtonRef, setPlayButtonRef] = useState<ViewInstance | null>(null);
  const [progressBarRef, setProgressBarRef] = useState<ViewInstance | null>(
    null,
  );
  const [skipSegmentRef, setSkipSegmentRef] = useState<ViewInstance | null>(
    null,
  );
  const [nextEpisodeRef, setNextEpisodeRef] = useState<ViewInstance | null>(
    null,
  );
  // Holds the focus while the controls are hidden, so hidden buttons get no select.
  const focusOverlayRef = useRef<ViewInstance>(null);
  const controlsInteractionRef = useRef<() => void>(() => {});
  const exitingRef = useRef(false);
  const [isExiting, setIsExiting] = useState(false);

  const menus = useTVTrackMenus({
    item,
    mediaSource,
    settings,
    bitrateValue,
    audioIndex,
    subtitleIndex,
    subtitleDelay,
    onAudioIndexChange,
    onSubtitleIndexChange,
    onBitrateChange,
    onSubtitleDelayChange,
    onRefreshSubtitleTracks,
    addSubtitleFile,
    onToggleTechnicalInfo,
    interactionRef: controlsInteractionRef,
  });
  const { lastOpenedModal, setLastOpenedModal } = menus;

  const {
    trickPlayUrl,
    calculateTrickplayUrl,
    trickplayInfo,
    prefetchAllTrickplayImages,
  } = useTrickplay(item, mediaSource?.Id);

  // The playing version's runtime: seek limit, remaining time, countdown.
  const maxMs = ticksToMs(getPlayingRunTimeTicks(item, mediaSource));
  const max = useSharedValue(maxMs);
  const isLiveTV = isLiveTvItem(item);

  const controlsOpacity = useSharedValue(showControls ? 1 : 0);
  const bottomTranslateY = useSharedValue(showControls ? 0 : 50);

  useEffect(() => {
    prefetchAllTrickplayImages();
  }, [prefetchAllTrickplayImages]);

  useEffect(() => {
    const animationConfig = {
      duration: 300,
      easing: Easing.out(Easing.quad),
    };
    controlsOpacity.value = withTiming(showControls ? 1 : 0, animationConfig);
    bottomTranslateY.value = withTiming(showControls ? 0 : 30, animationConfig);
  }, [showControls, controlsOpacity, bottomTranslateY]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
  }));
  const bottomAnimatedStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    transform: [{ translateY: bottomTranslateY.value }],
  }));

  const seeking = useTVSeek({
    progress,
    max,
    seek,
    isLiveTV,
    showControls,
    calculateTrickplayUrl,
    interactionRef: controlsInteractionRef,
  });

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
    chapterPositions,
  } = useChapterNavigation({
    chapters: item.Chapters,
    progress,
    maxMs,
    seek,
  });

  const offline = useOfflineMode();
  const { data: segments } = useSegments(
    item.Id ?? "",
    offline,
    downloadedFiles,
    api,
  );
  const {
    activeSegment,
    skipActiveSegment,
    showSkipButton,
    isOutroActive,
    skipOutro: skipCredit,
    hasContentAfterCredits,
    skippedNotice,
  } = useMediaSegments({
    segments,
    currentTime,
    maxMs,
    seek,
    play: _play,
    isPlaying,
    isBuffering,
  });

  // The outro has its own card, which composes with the Next Episode
  // countdown; the other segment types share the generic one.
  const showSkipCreditButton = isOutroActive;
  const activeSegmentType =
    isOutroActive || !activeSegment
      ? "intro"
      : (activeSegment.type.toLowerCase() as Lowercase<SegmentType>);

  // A next item exists for an episode when the series has one, otherwise only
  // in a play queue.
  const isCountdownActive =
    !!nextItem &&
    remainingTime > 0 &&
    remainingTime <= NEXT_EPISODE_COUNTDOWN_MS;
  const showCreditsCard =
    showSkipCreditButton &&
    (hasContentAfterCredits || !nextItem) &&
    !isCountdownActive;
  // These cards hold the focus while they show.
  const isSkipOrCountdownVisible =
    (showSkipButton && !isCountdownActive) ||
    showCreditsCard ||
    isCountdownActive;

  const toggleControls = useCallback(() => {
    if (isSkipOrCountdownVisible) return;
    setShowControls(!showControls);
  }, [showControls, setShowControls, isSkipOrCountdownVisible]);

  const handleRemoteInteraction = useCallback(() => {
    controlsInteractionRef.current();
  }, []);

  const handleVerticalDpad = useCallback(() => {
    if (isSkipOrCountdownVisible) return;
    setFocusPlayButton(true);
    setShowControls(true);
  }, [setShowControls, isSkipOrCountdownVisible]);

  const hideControls = useCallback(() => {
    setShowControls(false);
    setFocusPlayButton(false);
    // lastOpenedModal only returns the focus right after a sheet; left set,
    // the play button focus below would never fire again.
    setLastOpenedModal(null);
  }, [setShowControls, setLastOpenedModal]);

  // Hidden buttons are also not focusable; this parks the focus on a valid target.
  useRetryTVFocus(!showControls && !isSkipOrCountdownVisible, focusOverlayRef);
  // hasTVPreferredFocus is honoured on mount only, and these buttons never
  // unmount, so a re-show moves the focus explicitly.
  useRetryTVFocus(
    showControls &&
      focusPlayButton &&
      !isCountdownActive &&
      lastOpenedModal === null &&
      !isSkipOrCountdownVisible &&
      !!playButtonRef,
    playButtonRef,
  );

  const handleBack = useCallback(() => {
    router.back();
  }, [router]);

  const handleWillExit = useCallback(() => {
    exitingRef.current = true;
    setIsExiting(true);
  }, []);

  const handleCancelExit = useCallback(() => {
    exitingRef.current = false;
    setIsExiting(false);
  }, []);

  const { isSliding: isRemoteSliding } = useRemoteControl({
    showControls: showControls,
    toggleControls,
    togglePlay,
    isProgressBarFocused,
    onSeekLeft: seeking.progressSeekLeft,
    onSeekRight: seeking.progressSeekRight,
    onMinimalSeekLeft: seeking.minimalSeekLeft,
    onMinimalSeekRight: seeking.minimalSeekRight,
    onInteraction: handleRemoteInteraction,
    onLongSeekLeftStart: seeking.dpadLongSeekBackward,
    onLongSeekRightStart: seeking.dpadLongSeekForward,
    onLongSeekStop: seeking.stopContinuousSeeking,
    onVerticalDpad: handleVerticalDpad,
    onHideControls: hideControls,
    onBack: handleBack,
    onWillExit: handleWillExit,
    onCancelExit: handleCancelExit,
    videoTitle: item?.Name ?? undefined,
  });

  const { handleControlsInteraction } = useControlsTimeout({
    showControls: showControls,
    isSliding: isRemoteSliding,
    episodeView: false,
    onHideControls: hideControls,
    timeout: TV_AUTO_HIDE_TIMEOUT,
    disabled: false,
  });

  controlsInteractionRef.current = handleControlsInteraction;

  const withInteraction = useCallback(
    (action?: () => void) => () => {
      action?.();
      controlsInteractionRef.current();
    },
    [],
  );
  const handlePlayPauseButton = useMemo(
    () => withInteraction(togglePlay),
    [withInteraction, togglePlay],
  );
  const handleToggleMuteButton = useMemo(
    () => withInteraction(onToggleMute),
    [withInteraction, onToggleMute],
  );
  const handlePreviousItem = useMemo(
    () => withInteraction(goToPreviousItem),
    [withInteraction, goToPreviousItem],
  );

  const goToNextItem = useTVNextItem({
    nextItem,
    settings,
    audioIndex,
    subtitleIndex,
    mediaSource,
    bitrateValue,
    offline,
  });

  const handleNextItemButton = useMemo(
    () => withInteraction(goToNextItemProp ?? goToNextItem),
    [withInteraction, goToNextItemProp, goToNextItem],
  );

  const handleAutoPlayFinish = useCallback(() => {
    if (exitingRef.current) return;
    goToNextItem();
  }, [goToNextItem]);

  // After a skip lands its card unmounts; with the controls up nothing would
  // take the focus, so the play button is primed for it.
  const skipAndFocus = (skip: () => void) => () => {
    if (showControls) setFocusPlayButton(true);
    skip();
  };

  const topOverlayFocusTarget = skipSegmentRef ?? nextEpisodeRef;
  const seekBubble = {
    trickPlayUrl,
    trickplayInfo,
    time: seeking.seekBubbleTime,
    progress: seeking.effectiveProgress,
    max,
    progressBarWidth,
    visible: seeking.showSeekBubble,
  };
  const timeRow = (
    <TVTimeRow
      currentTime={currentTime}
      remainingTime={remainingTime}
      isLiveTV={isLiveTV}
    />
  );
  return (
    <View style={styles.controlsContainer} pointerEvents='box-none'>
      <Animated.View
        style={[styles.darkOverlay, overlayAnimatedStyle]}
        pointerEvents='none'
      />

      {/* Holds the focus while the controls are hidden; select toggles play. */}
      <Pressable
        ref={focusOverlayRef}
        style={styles.focusStealingOverlay}
        pointerEvents={
          showControls || isSkipOrCountdownVisible ? "none" : "auto"
        }
        focusable={!showControls && !isSkipOrCountdownVisible}
        hasTVPreferredFocus={!showControls && !isSkipOrCountdownVisible}
        onPress={() => {
          togglePlay();
          setShowControls(true);
          setFocusPlayButton(true);
        }}
      />

      {getTechnicalInfo && (
        <TechnicalInfoOverlay
          showControls={showControls}
          visible={showTechnicalInfo ?? false}
          getTechnicalInfo={getTechnicalInfo}
          playMethod={playMethod}
          transcodeReasons={transcodeReasons}
          mediaSource={mediaSource}
          item={item}
          currentAudioIndex={audioIndex}
          currentSubtitleIndex={subtitleIndex}
        />
      )}

      <TVSkipSegmentCard
        show={showSkipButton && !isCountdownActive}
        onPress={skipAndFocus(skipActiveSegment)}
        type={activeSegmentType}
        controlsVisible={showControls}
        refSetter={setSkipSegmentRef}
        hasTVPreferredFocus={!showControls}
        playButtonRef={showControls ? playButtonRef : null}
      />

      <SegmentSkippedNotice segment={skippedNotice} />

      <TVSkipSegmentCard
        show={showCreditsCard}
        onPress={skipAndFocus(skipCredit)}
        type='credits'
        controlsVisible={showControls}
        refSetter={setSkipSegmentRef}
        hasTVPreferredFocus={!showControls}
        playButtonRef={showControls ? playButtonRef : null}
      />

      {nextItem && (
        <TVNextEpisodeCountdown
          nextItem={nextItem}
          api={api}
          show={isCountdownActive}
          isPlaying={isPlaying && !isExiting}
          onFinish={handleAutoPlayFinish}
          onPlayNext={handleNextItemButton}
          controlsVisible={showControls}
          refSetter={setNextEpisodeRef}
          hasTVPreferredFocus={!showControls}
          playButtonRef={showControls ? playButtonRef : null}
        />
      )}

      <TVMinimalSeekBar
        visible={seeking.showMinimalSeekBar}
        showControls={showControls}
        animatedStyle={seeking.minimalSeekBarAnimatedStyle}
        bubble={seekBubble}
        cacheProgress={cacheProgress}
        chapterPositions={chapterPositions}
        timeRow={timeRow}
      />

      <Animated.View
        style={[styles.bottomContainer, bottomAnimatedStyle]}
        pointerEvents={showControls ? "auto" : "none"}
      >
        <TVBottomInner onTouchStart={handleControlsInteraction}>
          <View style={styles.metadataContainer}>
            {item?.Type === "Episode" && (
              <Text
                style={[styles.subtitleText, { fontSize: typography.body }]}
              >
                {episodeSubtitle(t, item)}
              </Text>
            )}
            <View style={styles.titleRow}>
              <Text
                style={[styles.titleText, { fontSize: typography.heading }]}
              >
                {item?.Name}
              </Text>
              {isLiveTV && (
                <View style={styles.liveBadge}>
                  <Text
                    style={[
                      styles.liveBadgeText,
                      { fontSize: typography.callout },
                    ]}
                  >
                    {t("player.live")}
                  </Text>
                </View>
              )}
            </View>
            {item?.Type === "Movie" && (
              <Text
                style={[styles.subtitleText, { fontSize: typography.body }]}
              >
                {item?.ProductionYear}
              </Text>
            )}
          </View>

          {/* Up from the buttons: the skip or next episode card on screen. */}
          {topOverlayFocusTarget && (
            <TVFocusGuideView
              destinations={[topOverlayFocusTarget]}
              style={styles.focusGuide}
            />
          )}

          <View style={styles.controlButtonsRow}>
            <TVControlButton
              icon='play-skip-back'
              onPress={handlePreviousItem}
              disabled={!previousItem}
              size={28}
              focusable={showControls}
            />
            {hasChapters && (
              <TVControlButton
                icon='play-back'
                onPress={goToPreviousChapter}
                disabled={!hasPreviousChapter}
                size={24}
                focusable={showControls}
              />
            )}
            <TVControlButton
              icon={isPlaying ? "pause" : "play"}
              onPress={handlePlayPauseButton}
              size={36}
              refSetter={setPlayButtonRef}
              focusable={showControls}
              hasTVPreferredFocus={
                !isCountdownActive &&
                focusPlayButton &&
                lastOpenedModal === null
              }
            />
            {hasChapters && (
              <TVControlButton
                icon='play-forward'
                onPress={goToNextChapter}
                disabled={!hasNextChapter}
                size={24}
                focusable={showControls}
              />
            )}
            <TVControlButton
              icon='play-skip-forward'
              onPress={handleNextItemButton}
              disabled={!nextItem}
              size={28}
              focusable={showControls}
            />

            {/* With the transport: TV volume belongs to the display or the
                receiver over CEC, so this mutes the player itself, which also
                drives the automatic subtitles. */}
            {onToggleMute && (
              <TVControlButton
                icon={isMuted ? "volume-off" : "volume-medium"}
                onPress={handleToggleMuteButton}
                size={28}
                focusable={showControls}
              />
            )}

            <View style={styles.controlButtonsSpacer} />

            {onBitrateChange && !offline && !isLiveTV && (
              <TVControlButton
                icon='speedometer'
                onPress={menus.handleOpenQualitySheet}
                hasTVPreferredFocus={
                  !isCountdownActive && lastOpenedModal === "quality"
                }
                size={24}
              />
            )}

            {menus.hasAudioOptions && (
              <TVControlButton
                icon='volume-high'
                onPress={menus.handleOpenAudioSheet}
                focusable={showControls}
                hasTVPreferredFocus={
                  !isCountdownActive && lastOpenedModal === "audio"
                }
                size={24}
              />
            )}

            <TVControlButton
              icon='text'
              onPress={menus.handleOpenSubtitleSheet}
              focusable={showControls}
              hasTVPreferredFocus={
                !isCountdownActive && lastOpenedModal === "subtitle"
              }
              size={24}
            />

            {getTechnicalInfo && (
              <TVControlButton
                icon='code-slash'
                onPress={menus.handleToggleTechnicalInfo}
                focusable={showControls}
                hasTVPreferredFocus={
                  !isCountdownActive && lastOpenedModal === "techInfo"
                }
                size={24}
              />
            )}
          </View>

          <TVSeekBubble {...seekBubble} />

          {/* Down from the play button to the bar, and back up. */}
          {progressBarRef && (
            <TVFocusGuideView
              destinations={[progressBarRef]}
              style={styles.focusGuide}
            />
          )}
          {playButtonRef && (
            <TVFocusGuideView
              destinations={[playButtonRef]}
              style={styles.focusGuide}
            />
          )}

          {/* Left and right seek on the bar instead of moving the focus. */}
          <TVFocusGuideView trapFocusLeft trapFocusRight>
            <TVFocusableProgressBar
              progress={seeking.effectiveProgress}
              max={max}
              cacheProgress={cacheProgress}
              chapterPositions={chapterPositions}
              onFocus={() => setIsProgressBarFocused(true)}
              onBlur={() => setIsProgressBarFocused(false)}
              refSetter={setProgressBarRef}
              focusable={showControls}
              hasTVPreferredFocus={false}
            />
          </TVFocusGuideView>

          {timeRow}
        </TVBottomInner>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  controlsContainer: {
    ...StyleSheet.absoluteFill,
  },
  darkOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  focusStealingOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
  },
  bottomContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  metadataContainer: {
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  subtitleText: {
    color: "rgba(255,255,255,0.6)",
  },
  titleText: {
    color: "#fff",
    fontWeight: "bold",
  },
  liveBadge: {
    backgroundColor: "#EF4444",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
  },
  liveBadgeText: {
    color: "#FFF",
    fontWeight: "bold",
  },
  controlButtonsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 20,
    paddingVertical: 8,
  },
  controlButtonsSpacer: {
    flex: 1,
  },
  focusGuide: {
    height: 1,
    width: "100%",
  },
});
