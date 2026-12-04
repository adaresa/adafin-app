import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { msToTicks } from "@/utils/time";
import { CONTROLS_CONSTANTS } from "../constants";

const LIVE_EDGE_THRESHOLD_MS = 5000;
const SEEK_THRESHOLD_MS = 5000;
const BUTTON_SEEK_MS = 30 * 1000;
const DPAD_SEEK_MS = 10 * 1000;
const BUBBLE_HIDE_MS = 2000;
const MINIMAL_BAR_HIDE_MS = 2500;

interface Params {
  progress: SharedValue<number>;
  max: SharedValue<number>;
  seek: (ms: number) => void;
  isLiveTV: boolean;
  showControls: boolean;
  calculateTrickplayUrl: (ticks: number) => void;
  /** Resets the controls' auto-hide timer. */
  interactionRef: MutableRefObject<() => void>;
}

const toBubbleTime = (ms: number) => {
  const totalSeconds = Math.floor(ms / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};

/**
 * Seeking from the TV remote: 10 s D-pad steps on the focused bar, long
 * presses that start with 30 s and accelerate, and the minimal bar shown when the D-pad
 * seeks while the controls are hidden. Live TV does not seek past its edge.
 */
export function useTVSeek({
  progress,
  max,
  seek,
  isLiveTV,
  showControls,
  calculateTrickplayUrl,
  interactionRef,
}: Params) {
  const [showSeekBubble, setShowSeekBubble] = useState(false);
  const [seekBubbleTime, setSeekBubbleTime] = useState(toBubbleTime(0));
  const [showMinimalSeekBar, setShowMinimalSeekBar] = useState(false);
  const seekBubbleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const minimalSeekBarTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const continuousSeekRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seekAccelerationRef = useRef(1);

  const minimalSeekBarOpacity = useSharedValue(0);
  useEffect(() => {
    minimalSeekBarOpacity.value = withTiming(showMinimalSeekBar ? 1 : 0, {
      duration: 200,
      easing: Easing.out(Easing.quad),
    });
  }, [showMinimalSeekBar, minimalSeekBarOpacity]);
  const minimalSeekBarAnimatedStyle = useAnimatedStyle(() => ({
    opacity: minimalSeekBarOpacity.value,
  }));

  // The full controls replace the minimal bar at once.
  useEffect(() => {
    if (!showControls) return;
    setShowMinimalSeekBar(false);
    if (minimalSeekBarTimeoutRef.current) {
      clearTimeout(minimalSeekBarTimeoutRef.current);
      minimalSeekBarTimeoutRef.current = null;
    }
  }, [showControls]);

  // What the bar and bubble draw: follows progress in steps, eased on a jump.
  const effectiveProgress = useSharedValue(0);
  useAnimatedReaction(
    () => progress.value,
    (current) => {
      const progressDiff = Math.abs(current - effectiveProgress.value);
      if (progressDiff < CONTROLS_CONSTANTS.PROGRESS_UNIT_MS) return;
      effectiveProgress.value =
        progressDiff >= SEEK_THRESHOLD_MS
          ? withTiming(current, {
              duration: 200,
              easing: Easing.out(Easing.quad),
            })
          : current;
    },
    [],
  );

  const hideMinimalBarLater = useCallback(() => {
    if (minimalSeekBarTimeoutRef.current) {
      clearTimeout(minimalSeekBarTimeoutRef.current);
    }
    minimalSeekBarTimeoutRef.current = setTimeout(() => {
      setShowMinimalSeekBar(false);
    }, MINIMAL_BAR_HIDE_MS);
  }, []);

  const hideBubbleLater = useCallback(() => {
    if (seekBubbleTimeoutRef.current) {
      clearTimeout(seekBubbleTimeoutRef.current);
    }
    seekBubbleTimeoutRef.current = setTimeout(() => {
      setShowSeekBubble(false);
    }, BUBBLE_HIDE_MS);
  }, []);

  const atLiveEdge = useCallback(
    () => isLiveTV && max.value - progress.value < LIVE_EDGE_THRESHOLD_MS,
    [isLiveTV, max, progress],
  );

  const moveBy = useCallback(
    (deltaMs: number) => {
      const newPosition =
        deltaMs > 0
          ? Math.min(max.value, progress.value + deltaMs)
          : Math.max(0, progress.value + deltaMs);
      progress.value = newPosition;
      seek(newPosition);
      calculateTrickplayUrl(msToTicks(newPosition));
      setSeekBubbleTime(toBubbleTime(newPosition));
    },
    [max, progress, seek, calculateTrickplayUrl],
  );

  /** One step; `minimal` is the D-pad with the controls hidden. */
  const step = useCallback(
    (deltaMs: number, minimal: boolean) => {
      if (deltaMs > 0 && atLiveEdge()) {
        if (!minimal) interactionRef.current();
        return;
      }
      moveBy(deltaMs);
      setShowSeekBubble(true);
      if (minimal) {
        setShowMinimalSeekBar(true);
        hideMinimalBarLater();
      }
      hideBubbleLater();
      if (!minimal) interactionRef.current();
    },
    [atLiveEdge, moveBy, hideMinimalBarLater, hideBubbleLater, interactionRef],
  );

  const progressSeekRight = useCallback(
    () => step(DPAD_SEEK_MS, false),
    [step],
  );
  const progressSeekLeft = useCallback(
    () => step(-DPAD_SEEK_MS, false),
    [step],
  );
  const minimalSeekRight = useCallback(() => step(DPAD_SEEK_MS, true), [step]);
  const minimalSeekLeft = useCallback(() => step(-DPAD_SEEK_MS, true), [step]);

  const stopContinuousSeeking = useCallback(() => {
    if (continuousSeekRef.current) {
      clearInterval(continuousSeekRef.current);
      continuousSeekRef.current = null;
    }
    seekAccelerationRef.current = 1;
    hideBubbleLater();
    hideMinimalBarLater();
  }, [hideBubbleLater, hideMinimalBarLater]);

  const startContinuousSeek = useCallback(
    (direction: 1 | -1) => {
      if (direction > 0 && atLiveEdge()) return;
      seekAccelerationRef.current = 1;
      step(direction * BUTTON_SEEK_MS, false);

      continuousSeekRef.current = setInterval(() => {
        if (direction > 0 && atLiveEdge()) {
          stopContinuousSeeking();
          return;
        }
        moveBy(
          direction *
            CONTROLS_CONSTANTS.LONG_PRESS_INITIAL_SEEK *
            seekAccelerationRef.current *
            1000,
        );
        seekAccelerationRef.current = Math.min(
          seekAccelerationRef.current *
            CONTROLS_CONSTANTS.LONG_PRESS_ACCELERATION,
          CONTROLS_CONSTANTS.LONG_PRESS_MAX_ACCELERATION,
        );
        interactionRef.current();
      }, CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL);
    },
    [atLiveEdge, step, moveBy, stopContinuousSeeking, interactionRef],
  );

  // A D-pad long press with the controls hidden keeps the minimal bar up
  // until the press ends.
  const longSeek = useCallback(
    (direction: 1 | -1) => {
      if (!showControls) {
        setShowMinimalSeekBar(true);
        if (minimalSeekBarTimeoutRef.current) {
          clearTimeout(minimalSeekBarTimeoutRef.current);
          minimalSeekBarTimeoutRef.current = null;
        }
      }
      startContinuousSeek(direction);
    },
    [showControls, startContinuousSeek],
  );
  const dpadLongSeekForward = useCallback(() => longSeek(1), [longSeek]);
  const dpadLongSeekBackward = useCallback(() => longSeek(-1), [longSeek]);

  return {
    effectiveProgress,
    showSeekBubble,
    seekBubbleTime,
    showMinimalSeekBar,
    minimalSeekBarAnimatedStyle,
    progressSeekLeft,
    progressSeekRight,
    minimalSeekLeft,
    minimalSeekRight,
    dpadLongSeekForward,
    dpadLongSeekBackward,
    stopContinuousSeeking,
  };
}
