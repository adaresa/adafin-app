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
/** After a seek the player goes on reporting where it was for about this long. */
const SETTLE_MS = 1500;
/** A held key stops this short of the end, or it would run into the next episode. */
const HOLD_END_MS = 30 * 1000;

interface Params {
  progress: SharedValue<number>;
  max: SharedValue<number>;
  seek: (ms: number) => void;
  /** Holds back the player's own position while a key is held. */
  isSeeking: SharedValue<boolean>;
  isLiveTV: boolean;
  showControls: boolean;
  calculateTrickplayUrl: (ticks: number) => void;
  interactionRef: MutableRefObject<() => void>;
}

/** TV remote seeking: D-pad steps, accelerating long presses, the minimal bar. Live TV stops at its edge. */
export function useTVSeek({
  progress,
  max,
  seek,
  isSeeking,
  isLiveTV,
  showControls,
  calculateTrickplayUrl,
  interactionRef,
}: Params) {
  const [showSeekBubble, setShowSeekBubble] = useState(false);
  const [seekTargetMs, setSeekTargetMs] = useState(0);
  const [showMinimalSeekBar, setShowMinimalSeekBar] = useState(false);
  const seekBubbleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const minimalSeekBarTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const continuousSeekRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seekAccelerationRef = useRef(1);
  // Where the last press went: the next one counts from there, not from a
  // position the player reports late.
  const aimRef = useRef<{ ms: number; at: number } | null>(null);
  const here = useCallback(() => {
    const aim = aimRef.current;
    const holds = continuousSeekRef.current !== null;
    return aim && (holds || Date.now() - aim.at < SETTLE_MS)
      ? aim.ms
      : progress.value;
  }, [progress]);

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
    () => isLiveTV && max.value - here() < LIVE_EDGE_THRESHOLD_MS,
    [isLiveTV, max, here],
  );

  /** `held` moves the bar alone; the video follows when the key is let go. */
  const moveBy = useCallback(
    (deltaMs: number, held = false) => {
      const from = here();
      const end = held && !isLiveTV ? max.value - HOLD_END_MS : max.value;
      const newPosition =
        deltaMs > 0
          ? Math.max(from, Math.min(end, from + deltaMs))
          : Math.max(0, from + deltaMs);
      aimRef.current = { ms: newPosition, at: Date.now() };
      progress.value = newPosition;
      if (!held) seek(newPosition);
      calculateTrickplayUrl(msToTicks(newPosition));
      setSeekTargetMs(newPosition);
    },
    [here, isLiveTV, max, progress, seek, calculateTrickplayUrl],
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
      const target = here();
      clearInterval(continuousSeekRef.current);
      continuousSeekRef.current = null;
      aimRef.current = { ms: target, at: Date.now() };
      seek(target);
      isSeeking.value = false;
    }
    seekAccelerationRef.current = 1;
    hideBubbleLater();
    hideMinimalBarLater();
  }, [here, seek, isSeeking, hideBubbleLater, hideMinimalBarLater]);
  useEffect(
    () => () => {
      if (!continuousSeekRef.current) return;
      clearInterval(continuousSeekRef.current);
      isSeeking.value = false;
    },
    [isSeeking],
  );

  const startContinuousSeek = useCallback(
    (direction: 1 | -1) => {
      if (continuousSeekRef.current || (direction > 0 && atLiveEdge())) return;
      seekAccelerationRef.current = 1;
      isSeeking.value = true;
      moveBy(direction * BUTTON_SEEK_MS, true);
      if (seekBubbleTimeoutRef.current) {
        clearTimeout(seekBubbleTimeoutRef.current);
      }
      setShowSeekBubble(true);
      interactionRef.current();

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
          true,
        );
        seekAccelerationRef.current = Math.min(
          seekAccelerationRef.current *
            CONTROLS_CONSTANTS.LONG_PRESS_ACCELERATION,
          CONTROLS_CONSTANTS.LONG_PRESS_MAX_ACCELERATION,
        );
        interactionRef.current();
      }, CONTROLS_CONSTANTS.LONG_PRESS_INTERVAL);
    },
    [atLiveEdge, isSeeking, moveBy, stopContinuousSeeking, interactionRef],
  );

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
    seekTargetMs,
    showMinimalSeekBar,
    progressSeekLeft,
    progressSeekRight,
    minimalSeekLeft,
    minimalSeekRight,
    dpadLongSeekForward,
    dpadLongSeekBackward,
    stopContinuousSeeking,
  };
}
