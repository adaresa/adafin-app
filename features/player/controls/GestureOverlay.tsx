import {
  type FC,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { radii } from "@/design/space";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { useHaptic } from "@/hooks/useHaptic";
import {
  addSystemVolumeListener,
  getSystemVolumeAsync,
  hideSystemVolumeIndicator,
} from "@/modules/system-volume";
import { useSettings } from "@/utils/atoms/settings";
import { CONTROLS_CONSTANTS, PLAYER_CHROME } from "./constants";
import { useGestureDetection } from "./hooks/useGestureDetection";
import { useVolumeAndBrightness } from "./hooks/useVolumeAndBrightness";
import { LevelIndicator } from "./LevelIndicator";

interface Props {
  showControls: boolean;
  onToggleControls: () => void;
  onSkipForward: () => void;
  onSkipBackward: () => void;
  onHoldSpeedStart?: () => void;
  onHoldSpeedEnd?: () => void;
  isPlaying?: boolean;
  /** Where the picture starts, under a letterbox bar. */
  videoTopOffset?: number;
  /** What the controls cover at each end: the level bars keep between them. */
  coveredTop?: number;
  coveredBottom?: number;
}

type Side = "left" | "right";

interface Pill {
  icon: TideIconName;
  text: string;
  placement: Side | "top";
}

const PILL_MS = 700;
const TOP_GAP = 12;
/** Beside the thumb, not under it, and clear of the center controls. */
const LEVEL_EDGE = 28;

/** A shared opacity that comes at once and goes after a while, or when told. */
const useFlash = () => {
  const opacity = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideIn = useCallback(
    (ms: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        opacity.value = withTiming(0, { duration: duration.base });
      }, ms);
    },
    [opacity],
  );
  const show = useCallback(() => {
    clearTimeout(timer.current);
    opacity.value = withTiming(1, { duration: duration.fast });
  }, [opacity]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { opacity, show, hideIn };
};

const Flash: FC<{
  opacity: SharedValue<number>;
  style: ViewStyle;
  children: ReactNode;
}> = ({ opacity, style, children }) => {
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents='none' style={[styles.flash, style, animated]}>
      {children}
    </Animated.View>
  );
};

/**
 * Everything a finger does on the picture itself: a tap for the controls,
 * a swipe to skip, a drag for brightness or volume, a hold for speed, and
 * the short sign each of them gives.
 */
export const GestureOverlay = ({
  showControls,
  onToggleControls,
  onSkipForward,
  onSkipBackward,
  onHoldSpeedStart,
  onHoldSpeedEnd,
  isPlaying = true,
  videoTopOffset = 0,
  coveredTop = 0,
  coveredBottom = 0,
}: Props) => {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const lightHaptic = useHaptic("light");
  const insets = useControlsSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  const [pill, setPill] = useState<Pill>();
  const {
    opacity: pillOpacity,
    show: showPill,
    hideIn: hidePillIn,
  } = useFlash();
  const volume = useSharedValue(0);
  const [muted, setMuted] = useState(false);
  const {
    opacity: volumeOpacity,
    show: showVolume,
    hideIn: hideVolumeIn,
  } = useFlash();
  const brightness = useSharedValue(0);
  const {
    opacity: brightnessOpacity,
    show: showBrightness,
    hideIn: hideBrightnessIn,
  } = useFlash();
  const isHoldSpeedActiveRef = useRef(false);
  const isVolumeDragRef = useRef(false);
  const knownVolumeRef = useRef<number | null>(null);
  const isBrightnessDragRef = useRef(false);

  // The volume keys: this bar in place of the system's, which covers the
  // picture. Not with the player's volume bar turned off in Settings.
  const drawsVolumeKeys = !settings.hideVolumeSlider;
  useEffect(() => {
    if (!drawsVolumeKeys) return;
    const release = hideSystemVolumeIndicator();
    let active = true;
    getSystemVolumeAsync().then((level) => {
      if (active) knownVolumeRef.current ??= level;
    });
    const subscription = addSystemVolumeListener((event) => {
      // Android also reports the level it already had as playback starts. Kept
      // through a drag too: a key may bring back the level from before it.
      const changed = event.volume !== knownVolumeRef.current;
      knownVolumeRef.current = event.volume;
      // A drag's own report, late: it would pull the bar back.
      if (isVolumeDragRef.current || !changed) return;
      volume.value = event.volume;
      setMuted(event.volume <= 0);
      showVolume();
      hideVolumeIn(PLAYER_CHROME.LEVEL_LINGER_MS);
    });
    return () => {
      active = false;
      subscription.remove();
      release();
    };
  }, [drawsVolumeKeys, volume, showVolume, hideVolumeIn]);

  const {
    startVolumeDrag,
    updateVolumeDrag,
    endVolumeDrag,
    startBrightnessDrag,
    updateBrightnessDrag,
    endBrightnessDrag,
  } = useVolumeAndBrightness({
    onVolumeChange: (percent: number) => {
      volume.value = percent / 100;
      setMuted(percent === 0);
      showVolume();
      // While the finger is down the bar stays, moving or not.
      if (!isVolumeDragRef.current) {
        hideVolumeIn(PLAYER_CHROME.LEVEL_LINGER_MS);
      }
    },
    onBrightnessChange: (percent: number) => {
      brightness.value = percent / 100;
      showBrightness();
      if (!isBrightnessDragRef.current) {
        hideBrightnessIn(PLAYER_CHROME.LEVEL_LINGER_MS);
      }
    },
  });

  const skip = useCallback(
    (direction: "forward" | "back") => {
      if (!settings.enableHorizontalSwipeSkip) return;
      const forward = direction === "forward";
      if (forward) onSkipForward();
      else onSkipBackward();
      setPill({
        icon: forward ? "forward" : "backward",
        text: forward
          ? `+${settings.forwardSkipTime} s`
          : `−${settings.rewindSkipTime} s`,
        placement: forward ? "right" : "left",
      });
      showPill();
      hidePillIn(PILL_MS);
    },
    [
      settings.enableHorizontalSwipeSkip,
      settings.forwardSkipTime,
      settings.rewindSkipTime,
      onSkipForward,
      onSkipBackward,
      showPill,
      hidePillIn,
    ],
  );
  const handleSkipForward = useCallback(() => skip("forward"), [skip]);
  const handleSkipBackward = useCallback(() => skip("back"), [skip]);

  const handleHoldSpeedStart = useCallback(() => {
    if (!settings.enableHoldToSpeed) return;
    if (!isPlaying) return;
    if (isHoldSpeedActiveRef.current) return;
    isHoldSpeedActiveRef.current = true;
    lightHaptic();
    onHoldSpeedStart?.();
    setPill({
      icon: "forward",
      text: `${settings.holdToSpeedRate}×`,
      placement: "top",
    });
    showPill();
  }, [
    settings.enableHoldToSpeed,
    settings.holdToSpeedRate,
    isPlaying,
    lightHaptic,
    onHoldSpeedStart,
    showPill,
  ]);

  const handleHoldSpeedEnd = useCallback(() => {
    if (!isHoldSpeedActiveRef.current) return;
    isHoldSpeedActiveRef.current = false;
    onHoldSpeedEnd?.();
    hidePillIn(0);
  }, [onHoldSpeedEnd, hidePillIn]);

  // Picture in picture unmounts the controls mid-hold.
  useEffect(() => handleHoldSpeedEnd, [handleHoldSpeedEnd]);

  const handleVerticalDragStart = useCallback(
    (side: Side, startY: number) => {
      if (side === "left" && settings.enableLeftSideBrightnessSwipe) {
        lightHaptic();
        isBrightnessDragRef.current = true;
        startBrightnessDrag(startY);
      } else if (side === "right" && settings.enableRightSideVolumeSwipe) {
        lightHaptic();
        isVolumeDragRef.current = true;
        startVolumeDrag(startY);
      }
    },
    [
      settings.enableLeftSideBrightnessSwipe,
      settings.enableRightSideVolumeSwipe,
      lightHaptic,
      startBrightnessDrag,
      startVolumeDrag,
    ],
  );

  const handleVerticalDragMove = useCallback(
    (side: Side, deltaY: number) => {
      if (side === "left" && settings.enableLeftSideBrightnessSwipe) {
        updateBrightnessDrag(deltaY);
      } else if (side === "right" && settings.enableRightSideVolumeSwipe) {
        updateVolumeDrag(deltaY);
      }
    },
    [
      settings.enableLeftSideBrightnessSwipe,
      settings.enableRightSideVolumeSwipe,
      updateBrightnessDrag,
      updateVolumeDrag,
    ],
  );

  const handleVerticalDragEnd = useCallback(
    (side: Side) => {
      if (side === "left") {
        isBrightnessDragRef.current = false;
        endBrightnessDrag();
        hideBrightnessIn(PLAYER_CHROME.LEVEL_LINGER_MS);
        return;
      }
      isVolumeDragRef.current = false;
      endVolumeDrag();
      hideVolumeIn(PLAYER_CHROME.LEVEL_LINGER_MS);
    },
    [endBrightnessDrag, endVolumeDrag, hideBrightnessIn, hideVolumeIn],
  );

  // Wired only while enabled: a disabled one would swallow the other gestures.
  const holdSpeedEnabled = settings.enableHoldToSpeed;

  const {
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  } = useGestureDetection({
    onSwipeLeft: handleSkipBackward,
    onSwipeRight: handleSkipForward,
    onVerticalDragStart: handleVerticalDragStart,
    onVerticalDragMove: handleVerticalDragMove,
    onVerticalDragEnd: handleVerticalDragEnd,
    onTap: onToggleControls,
    onLongPressStart: holdSpeedEnabled ? handleHoldSpeedStart : undefined,
    onLongPressEnd: holdSpeedEnabled ? handleHoldSpeedEnd : undefined,
    longPressDuration: CONTROLS_CONSTANTS.HOLD_SPEED_DELAY,
    windowWidth,
    windowHeight,
  });

  const pillPlace: ViewStyle =
    pill?.placement === "top"
      ? {
          top: Math.max(videoTopOffset, insets.top) + TOP_GAP,
          left: 0,
          right: 0,
        }
      : {
          top: 0,
          bottom: 0,
          [pill?.placement === "left" ? "left" : "right"]: 0,
          width: "34%",
        };
  return (
    <>
      <Pressable
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        // A cancelled touch never delivers touchEnd.
        onTouchCancel={handleTouchCancel}
        // Touches come through the handlers above; a screen reader's tap is
        // not a touch.
        accessibilityRole='button'
        accessibilityLabel={t(
          showControls ? "player.hide_controls" : "player.show_controls",
        )}
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={onToggleControls}
        style={StyleSheet.absoluteFill}
      />

      <Flash opacity={pillOpacity} style={pillPlace}>
        {pill ? <PillView pill={pill} /> : null}
      </Flash>
      <Flash
        opacity={brightnessOpacity}
        style={{
          top: coveredTop,
          bottom: coveredBottom,
          left: insets.left + LEVEL_EDGE,
        }}
      >
        <LevelIndicator level={brightness} icon='brightness' />
      </Flash>
      <Flash
        opacity={volumeOpacity}
        style={{
          top: coveredTop,
          bottom: coveredBottom,
          right: insets.right + LEVEL_EDGE,
        }}
      >
        <LevelIndicator level={volume} icon={muted ? "muted" : "volume"} />
      </Flash>
    </>
  );
};

const PillView = ({ pill }: { pill: Pill }) => (
  <View style={styles.pill}>
    <TideIcon name={pill.icon} size={18} color={tide.text} />
    <TideText variant='button' tabular maxFontSizeMultiplier={1.4}>
      {pill.text}
    </TideText>
  </View>
);

const styles = StyleSheet.create({
  flash: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.reader, 0.6),
  },
});
