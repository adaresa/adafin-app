import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { useIsFocused, useLocalSearchParams } from "expo-router";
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
  ActivityIndicator,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { TVNextEpisodeCountdown } from "@/components/tv/TVNextEpisodeCountdown";
import { TVPill } from "@/components/tv/TVPill";
import { TVSkipSegmentCard } from "@/components/tv/TVSkipSegmentCard";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { duration } from "@/design/motion";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { useTVEpisodesModal } from "@/hooks/useTVEpisodesModal";
import { useTVEventHandler } from "@/hooks/useTVEventHandler";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import type { TechnicalInfo } from "@/modules/mpv-player";
import type { DownloadedItem } from "@/providers/Downloads/types";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import type { BitrateRequest } from "@/utils/bitrate";
import {
  currentChapterIndex,
  formatChapterTime,
  sortedChapters,
} from "@/utils/chapters";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { scaleSize } from "@/utils/scaleSize";
import { useSegments } from "@/utils/segments";
import {
  markStillWatchingInput,
  recordStillWatchingAutoplay,
  resetStillWatchingSession,
} from "@/utils/stillWatching";
import { useSlowWait } from "./CenterControls";
import { PLAYER_CHROME } from "./constants";
import { useChapterNavigation } from "./hooks/useChapterNavigation";
import { useNextEpisodeOffer } from "./hooks/useNextEpisodeOffer";
import {
  usePlayerTimeline,
  usePlayingRuntime,
} from "./hooks/usePlayerTimeline";
import { useRaisedSubtitles } from "./hooks/useRaisedSubtitles";
import { useRemoteControl } from "./hooks/useRemoteControl";
import { useVideoTime } from "./hooks/useVideoTime";
import { PlayerScrim } from "./PlayerScrim";
import { useClosePlayer } from "./PlayerTopBar";
import { SegmentSkippedNotice } from "./SegmentSkippedNotice";
import { TechnicalInfoOverlay } from "./TechnicalInfoOverlay";
import { TVPlayerTitle } from "./tv/TVPlayerTitle";
import { TVScrubber } from "./tv/TVScrubber";
import { seekFrameHeight } from "./tv/TVSeekPreview";
import { TVStillWatching } from "./tv/TVStillWatching";
import { useTVFocusKeeper } from "./tv/useTVFocusKeeper";
import { useTVSeek } from "./tv/useTVSeek";
import { useTVTrackMenus } from "./tv/useTVTrackMenus";
import { useControlsTimeout } from "./useControlsTimeout";
import { PlaybackSpeedScope } from "./utils/playback-speed-settings";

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
  isMuted?: boolean;
  /** Toggles the player's own mute; omit to hide the control. */
  onToggleMute?: () => void;
  playbackSpeed: number;
  setPlaybackSpeed: (speed: number, scope: PlaybackSpeedScope) => void;
  isZoomedToFill: boolean;
  onZoomToggle: () => void;
  previousItem?: BaseItemDto | null;
  nextItem?: BaseItemDto | null;
  goToItem: (item: BaseItemDto) => void;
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

interface Action {
  key: string;
  icon: TideIconName;
  label: string;
  onPress: () => void;
}

const AUTO_HIDE_MS = 5000;
/** Android TV cuts off a little of each edge on some sets. */
const EDGE = scaleSize(96);
/** What can hold the focus, next to the actions by their own keys. */
const SCRUBBER = "scrubber";
/** The next-episode card reaches the middle, and long subtitles reach the card. */
const NEXT_CARD_SHARE = 0.5;
const CARD = "card";
/** Holds it while the controls are away, so that no hidden button gets an OK. */
const OVERLAY = "overlay";

const endsAt = (remainingMs: number) =>
  new Date(Date.now() + remainingMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/**
 * The TV player's controls. The focus starts on the scrubber, where left and
 * right seek and OK pauses; Down reaches the named actions under it.
 */
export const Controls: FC<Props> = ({
  item,
  seek,
  play,
  pause,
  togglePlay,
  isPlaying,
  isSeeking,
  progress,
  cacheProgress,
  isBuffering = false,
  showControls,
  setShowControls,
  mediaSource,
  audioIndex,
  subtitleIndex,
  onAudioIndexChange,
  onSubtitleIndexChange,
  onBitrateChange,
  isMuted = false,
  onToggleMute,
  playbackSpeed,
  setPlaybackSpeed,
  isZoomedToFill,
  onZoomToggle,
  previousItem,
  nextItem,
  goToItem,
  onRefreshSubtitleTracks,
  addSubtitleFile,
  subtitleDelay = 0,
  onSubtitleDelayChange,
  showTechnicalInfo = false,
  onToggleTechnicalInfo,
  getTechnicalInfo,
  playMethod,
  transcodeReasons,
  downloadedFiles,
}) => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { settings } = useSettings();
  const offline = useOfflineMode();
  const closePlayer = useClosePlayer();
  const { showOptions } = useTVOptionModal();
  const { showEpisodes } = useTVEpisodesModal();
  const { height: windowHeight } = useWindowDimensions();
  const { playbackPosition, bitrateValue } = useLocalSearchParams<{
    playbackPosition: string;
    bitrateValue: string;
  }>();
  const isLiveTV = isLiveTvItem(item);

  // A panel is a screen of its own, over this one: it takes the remote and the controls' place.
  const hasScreen = useIsFocused();
  const [stillWatchingVisible, setStillWatchingVisible] = useState(false);
  const inCharge = hasScreen && !stillWatchingVisible;
  const controlsShown = showControls && inCharge;
  const [isExiting, setIsExiting] = useState(false);

  const [focused, setFocused] = useState<string | null>(null);
  /** What takes the focus when the controls come up: a closed panel's own button. */
  const [returnTo, setReturnTo] = useState(SCRUBBER);
  const [views, setViews] = useState<Record<string, ViewInstance | null>>({});
  /** Everything that can hold the focus says so, and where it is. */
  const holder = useMemo(() => {
    const props = new Map<string, ReturnType<typeof make>>();
    const make = (key: string) => ({
      refSetter: (view: ViewInstance | null) =>
        setViews((all) => (all[key] === view ? all : { ...all, [key]: view })),
      onFocus: () => setFocused(key),
      onBlur: () => setFocused((held) => (held === key ? null : held)),
    });
    return (key: string) => {
      const made = props.get(key) ?? make(key);
      props.set(key, made);
      return made;
    };
  }, []);
  const interactionRef = useRef<() => void>(() => {});

  const { trickPlayUrl, calculateTrickplayUrl, trickplayInfo, maxMs, max } =
    usePlayingRuntime(item, mediaSource);
  usePlayerTimeline({ item, progress, max, maxMs, playbackPosition });
  const { currentTime, remainingTime } = useVideoTime({
    progress,
    max,
    isSeeking,
  });
  // Until the first tick both times are 0, whatever the video resumes at.
  const clockStarted = currentTime > 0 || remainingTime > 0;
  const { chapterPositions } = useChapterNavigation({
    chapters: item.Chapters,
    progress,
    maxMs,
    seek,
  });

  const seeking = useTVSeek({
    progress,
    max,
    seek,
    isSeeking,
    isLiveTV,
    showControls: controlsShown,
    calculateTrickplayUrl,
    interactionRef,
  });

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
    skipOutro,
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

  const {
    willShowNextEpisode,
    showNextEpisode,
    autoAdvanceNextEpisode,
    declineNextEpisode,
    stillWatchingRequired,
    disarmStillWatching,
  } = useNextEpisodeOffer({
    item,
    nextItem,
    currentTime,
    remainingTime,
    maxMs,
    playbackSpeed,
    isOutroActive,
    hasContentAfterCredits,
    pause,
    stillWatchingVisible,
    setStillWatchingVisible,
  });

  // One card at a time, and none over a panel.
  const nextCard = inCharge && !!nextItem && showNextEpisode;
  const skipOutroCard =
    inCharge &&
    !nextCard &&
    isOutroActive &&
    (hasContentAfterCredits || !willShowNextEpisode);
  const skipCard =
    inCharge && !nextCard && !skipOutroCard && showSkipButton && clockStarted;
  const cardShown = nextCard || skipOutroCard || skipCard;

  const playByHand = (target: BaseItemDto) => {
    resetStillWatchingSession();
    disarmStillWatching();
    goToItem(target);
  };
  const playNextByItself = () => {
    if (!nextItem || isExiting) return;
    if (stillWatchingRequired || stillWatchingVisible) return;
    recordStillWatchingAutoplay();
    disarmStillWatching();
    goToItem(nextItem);
  };

  const showWith = useCallback(
    (key: string) => {
      setReturnTo(key);
      setShowControls(true);
    },
    [setShowControls],
  );
  const hideControls = useCallback(() => {
    setReturnTo(SCRUBBER);
    setShowControls(false);
  }, [setShowControls]);

  const target = !inCharge
    ? null
    : showControls
      ? returnTo
      : cardShown
        ? CARD
        : OVERLAY;
  useTVFocusKeeper({
    target,
    view: target === null ? null : views[target],
    focused,
  });
  // A card that goes, or a panel that comes, need not report its loss.
  useEffect(() => {
    if (!hasScreen) setFocused(null);
  }, [hasScreen]);
  useEffect(() => {
    if (!cardShown) setFocused((held) => (held === CARD ? null : held));
  }, [cardShown]);

  // What a closing panel leaves to do. A push from behind it would be dropped.
  const nextPanelRef = useRef<(() => void) | null>(null);
  const hasScreenRef = useRef(hasScreen);
  hasScreenRef.current = hasScreen;
  const openNext = useCallback((open: () => void) => {
    if (hasScreenRef.current) open();
    else nextPanelRef.current = open;
  }, []);
  useEffect(() => {
    if (!hasScreen) return;
    const open = nextPanelRef.current;
    nextPanelRef.current = null;
    open?.();
  }, [hasScreen]);

  const { openTracks, qualityPage } = useTVTrackMenus({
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
    openNext,
  });

  useRemoteControl({
    enabled: inCharge,
    showControls,
    togglePlay,
    isProgressBarFocused: focused === SCRUBBER,
    onSeekLeft: seeking.progressSeekLeft,
    onSeekRight: seeking.progressSeekRight,
    onMinimalSeekLeft: seeking.minimalSeekLeft,
    onMinimalSeekRight: seeking.minimalSeekRight,
    onInteraction: () => interactionRef.current(),
    onLongSeekLeftStart: seeking.dpadLongSeekBackward,
    onLongSeekRightStart: seeking.dpadLongSeekForward,
    onLongSeekStop: seeking.stopContinuousSeeking,
    // The next episode's two buttons stand over each other.
    onVerticalDpad: () => {
      if (!nextCard) showWith(SCRUBBER);
    },
    onHideControls: hideControls,
    onBack: closePlayer,
    onWillExit: () => setIsExiting(true),
    onCancelExit: () => setIsExiting(false),
    videoTitle: item.Name ?? undefined,
  });
  useTVEventHandler(() => markStillWatchingInput());

  const { handleControlsInteraction } = useControlsTimeout({
    showControls: controlsShown,
    isSliding: false,
    episodeView: false,
    onHideControls: hideControls,
    timeout: AUTO_HIDE_MS,
    // A paused video keeps its controls, as on a phone.
    disabled: !isPlaying,
  });
  interactionRef.current = handleControlsInteraction;

  const openMore = () => {
    const chapters = sortedChapters(item.Chapters);
    const chapter = currentChapterIndex(currentTime, item.Chapters);
    const onOff = (on: boolean) =>
      t(on ? "player.toggle_on" : "player.toggle_off");
    const options: TVOptionItem<() => void>[] = [];
    if (!isLiveTV) {
      options.push({
        icon: "restart",
        label: t("player.start_over"),
        selected: false,
        value: () => {
          seek(0);
          play();
        },
      });
    }
    if (previousItem) {
      options.push({
        icon: "previousItem",
        label: t(
          previousItem.Type === "Episode"
            ? "player.previous_episode"
            : "player.previous_item",
        ),
        selected: false,
        value: () => playByHand(previousItem),
      });
    }
    if (chapters.length > 1) {
      options.push({
        icon: "chapters",
        label: t("chapters.title"),
        detail: chapters[chapter]?.chapter.Name ?? undefined,
        selected: false,
        value: () => {},
        page: {
          title: t("chapters.title"),
          options: chapters.map((entry, index) => ({
            label:
              entry.chapter.Name ||
              t("chapters.chapter_number", { number: index + 1 }),
            detail: formatChapterTime(entry.positionMs),
            selected: index === chapter,
            value: entry.positionMs,
          })),
          onSelect: (positionMs: number) => {
            progress.value = positionMs;
            seek(positionMs);
          },
        },
      });
    }
    if (!isLiveTV) {
      options.push({
        icon: "playback",
        label: t("player.menu.speed"),
        detail: PLAYBACK_SPEEDS.find(({ value }) => value === playbackSpeed)
          ?.label,
        selected: false,
        value: () => {},
        page: {
          title: t("player.menu.speed"),
          options: PLAYBACK_SPEEDS.map(({ label, value }) => ({
            label,
            value,
            selected: value === playbackSpeed,
          })),
          onSelect: (speed: number) =>
            setPlaybackSpeed(speed, PlaybackSpeedScope.All),
        },
      });
    }
    if (onBitrateChange && !offline && !isLiveTV) {
      options.push({
        icon: "settings",
        label: qualityPage.title,
        detail: qualityPage.options.find(({ selected }) => selected)?.label,
        selected: false,
        value: () => {},
        page: qualityPage,
      });
    }
    options.push({
      icon: isZoomedToFill ? "zoomOut" : "zoomIn",
      label: t("player.zoom_to_fill"),
      detail: onOff(isZoomedToFill),
      selected: false,
      value: onZoomToggle,
    });
    // The player's own mute (TV volume is the display's or the receiver's); it
    // also drives the automatic subtitles.
    if (onToggleMute) {
      options.push({
        icon: isMuted ? "muted" : "volume",
        label: t("player.mute"),
        detail: onOff(isMuted),
        selected: false,
        value: onToggleMute,
      });
    }
    if (onToggleTechnicalInfo) {
      options.push({
        icon: "info",
        label: t("player.menu.technical_info"),
        detail: onOff(showTechnicalInfo),
        selected: false,
        value: onToggleTechnicalInfo,
      });
    }
    showOptions<() => void>({
      title: t("player.more"),
      options,
      onSelect: (choose) => choose(),
      deferApplyUntilDismissed: true,
    });
  };

  const actions: Action[] = [
    ...(item.Type === "Episode"
      ? [
          {
            key: "episodes",
            icon: "episodes" as const,
            label: t("player.episodes"),
            onPress: () => showEpisodes({ item, onPick: playByHand }),
          },
        ]
      : []),
    {
      key: "tracks",
      icon: "subtitles",
      label: t("player.audio_and_subtitles"),
      onPress: openTracks,
    },
    ...(nextItem
      ? [
          {
            key: "next",
            icon: "nextItem" as const,
            label: t(
              nextItem.Type === "Episode"
                ? "player.next_episode"
                : "player.next_item",
            ),
            onPress: () => playByHand(nextItem),
          },
        ]
      : []),
    { key: "more", icon: "more", label: t("player.more"), onPress: openMore },
  ];

  const [bottomHeight, setBottomHeight] = useState(0);
  const measureBottom = (event: LayoutChangeEvent) =>
    setBottomHeight(event.nativeEvent.layout.height);
  // A seek with the controls away brings back the scrubber alone, in its own place.
  const scrubberShown =
    controlsShown || (inCharge && seeking.showMinimalSeekBar);
  const chrome = useFade(scrubberShown);
  const titles = useFade(controlsShown && !seeking.showSeekBubble);
  const buttons = useFade(controlsShown);

  // Over the frame of a seek as well. ExoPlayer can't take them off the picture.
  const covering =
    bottomHeight +
    (seeking.showSeekBubble && trickPlayUrl
      ? seekFrameHeight(trickplayInfo)
      : 0);
  useRaisedSubtitles({
    covered: Math.max(
      scrubberShown ? covering / windowHeight : 0,
      nextCard ? NEXT_CARD_SHARE : 0,
    ),
  });

  const waiting = useSlowWait(isBuffering);
  const cardProps = {
    ...holder(CARD),
    controlsHeight: scrubberShown ? bottomHeight : 0,
    hasTVPreferredFocus: !showControls,
    downDestination: controlsShown ? views[SCRUBBER] : null,
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents='box-none'>
      <Animated.View
        pointerEvents='none'
        style={[StyleSheet.absoluteFill, chrome]}
      >
        <PlayerScrim topHeight={0} bottomHeight={bottomHeight} />
      </Animated.View>

      {/* OK pauses and shows the controls. */}
      <Pressable
        ref={holder(OVERLAY).refSetter}
        onFocus={holder(OVERLAY).onFocus}
        onBlur={holder(OVERLAY).onBlur}
        style={styles.focusOverlay}
        focusable={inCharge && !showControls && !cardShown}
        hasTVPreferredFocus={inCharge && !showControls && !cardShown}
        accessibilityLabel={t("player.show_controls")}
        onPress={() => {
          togglePlay();
          showWith(SCRUBBER);
        }}
      />

      {getTechnicalInfo ? (
        <TechnicalInfoOverlay
          showControls={showControls}
          visible={showTechnicalInfo}
          getTechnicalInfo={getTechnicalInfo}
          playMethod={playMethod}
          transcodeReasons={transcodeReasons}
          mediaSource={mediaSource}
          item={item}
          currentAudioIndex={audioIndex}
          currentSubtitleIndex={subtitleIndex}
        />
      ) : null}

      {waiting && inCharge ? (
        <View style={styles.waiting} pointerEvents='none'>
          <ActivityIndicator size='large' color={tide.text} />
        </View>
      ) : null}

      <SegmentSkippedNotice segment={skippedNotice} />
      <TVSkipSegmentCard
        {...cardProps}
        show={skipCard}
        type={activeSegment?.type ?? "Intro"}
        onPress={skipActiveSegment}
      />
      <TVSkipSegmentCard
        {...cardProps}
        show={skipOutroCard}
        type='Outro'
        onPress={skipOutro}
      />
      {nextItem ? (
        <TVNextEpisodeCountdown
          {...cardProps}
          nextItem={nextItem}
          show={nextCard}
          autoAdvance={autoAdvanceNextEpisode}
          remainingMs={remainingTime}
          isPlaying={isPlaying && !isExiting}
          itemId={item.Id}
          onFinish={playNextByItself}
          onPlayNext={() => playByHand(nextItem)}
          onDecline={declineNextEpisode}
        />
      ) : null}

      <Animated.View
        style={[styles.bottom, chrome]}
        pointerEvents={controlsShown ? "box-none" : "none"}
        onLayout={measureBottom}
        testID='player-bottom'
      >
        <Animated.View style={[styles.titles, titles]}>
          <TVPlayerTitle item={item} />
          {!isLiveTV && clockStarted ? (
            <TVText color='textBody' tabular>
              {t("player.ends_at", {
                time: endsAt(remainingTime / playbackSpeed),
              })}
            </TVText>
          ) : null}
        </Animated.View>

        {/* Up from the scrubber, wherever the card is. */}
        {controlsShown && cardShown && views[CARD] ? (
          <TVFocusGuideView destinations={[views[CARD]]} style={styles.guide} />
        ) : null}

        <TVFocusGuideView
          trapFocusLeft
          trapFocusRight
          style={styles.scrubberRow}
        >
          <TideIcon
            name={isPlaying ? "pause" : "play"}
            size={scaleSize(44)}
            color={tide.text}
          />
          <TVScrubber
            progress={seeking.effectiveProgress}
            max={max}
            cacheProgress={cacheProgress}
            chapterPositions={chapterPositions}
            preview={{
              trickPlayUrl,
              trickplayInfo,
              time: formatChapterTime(seeking.seekTargetMs),
              visible: seeking.showSeekBubble,
            }}
            active={focused === SCRUBBER || !controlsShown}
            focusable={controlsShown}
            label={t("player.position")}
            onPress={togglePlay}
            {...holder(SCRUBBER)}
          />
          {!isLiveTV && clockStarted ? (
            <TVText tabular style={styles.remaining}>
              {`-${formatChapterTime(remainingTime)}`}
            </TVText>
          ) : null}
        </TVFocusGuideView>

        <Animated.View style={buttons}>
          <TVFocusGuideView
            autoFocus
            trapFocusLeft
            trapFocusRight
            style={styles.actions}
          >
            {actions.map((action) => (
              <TVPill
                key={action.key}
                look='bare'
                icon={action.icon}
                label={action.label}
                focusable={controlsShown}
                {...holder(action.key)}
                onPress={() => {
                  setReturnTo(action.key);
                  action.onPress();
                }}
              />
            ))}
          </TVFocusGuideView>
        </Animated.View>
      </Animated.View>

      {stillWatchingVisible && nextItem ? (
        <TVStillWatching
          onContinue={() => playByHand(nextItem)}
          onLeave={closePlayer}
        />
      ) : null}
    </View>
  );
};

/** Comes and goes with `shown`. */
const useFade = (shown: boolean) => {
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(shown ? 1 : 0, {
      duration: shown ? duration.fast : PLAYER_CHROME.FADE_MS,
    });
  }, [shown, opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
};

const styles = StyleSheet.create({
  focusOverlay: { ...StyleSheet.absoluteFill, zIndex: 1 },
  waiting: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    paddingHorizontal: EDGE,
    paddingBottom: scaleSize(48),
  },
  titles: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: scaleSize(48),
    marginBottom: scaleSize(20),
  },
  scrubberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(28),
  },
  remaining: { minWidth: scaleSize(140), textAlign: "right" },
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: scaleSize(24),
    marginTop: scaleSize(20),
  },
  guide: { height: 1, width: "100%" },
});
