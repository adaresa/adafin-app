import { useEffect, useRef } from "react";
import {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";

const COUNTDOWN_WINDOW_MS = NEXT_EPISODE_COUNTDOWN_MS;
// Positions come about once a second: the last sample can sit that far short of the end.
const END_OF_ITEM_MS = 1000;
const SAMPLE_MS = 1000;

interface Params {
  show: boolean;
  /** False: nothing advances, for an unreliable trigger (credits metadata). */
  autoAdvance: boolean;
  remainingMs: number;
  isPlaying: boolean;
  itemId?: string | null;
  onFinish?: () => void;
}

/** Fills the next episode's bar as this one runs out, and calls `onFinish` once at its end. */
export const useNextEpisodeCountdown = ({
  show,
  autoAdvance,
  remainingMs,
  isPlaying,
  itemId,
  onFinish,
}: Params) => {
  const progress = useSharedValue(0);
  const hasAdvancedRef = useRef(false);
  // Until a sample of this item that is clearly not the end, the remaining
  // time is the previous episode's and would chain through a whole season.
  const hasSeenItemRunningRef = useRef(false);
  const countedItemRef = useRef(itemId);

  // From the media clock, not a timer: it already follows speed, pauses and seeks.
  const target =
    show && autoAdvance
      ? Math.min(Math.max(1 - remainingMs / COUNTDOWN_WINDOW_MS, 0), 1)
      : 0;

  useEffect(() => {
    if (!show) {
      cancelAnimation(progress);
      progress.value = 0;
      hasAdvancedRef.current = false;
      return;
    }

    // Freeze the fill: the tween in flight would creep on for up to a sample.
    if (!isPlaying) {
      cancelAnimation(progress);
      return;
    }

    progress.value = withTiming(target, {
      duration: SAMPLE_MS,
      easing: Easing.linear,
    });

    return () => {
      cancelAnimation(progress);
    };
  }, [show, target, progress, isPlaying]);

  useEffect(() => {
    if (countedItemRef.current !== itemId) {
      countedItemRef.current = itemId;
      // An in-place switch keeps this mounted with `show` still true.
      cancelAnimation(progress);
      progress.value = 0;
      hasSeenItemRunningRef.current = false;
      hasAdvancedRef.current = false;
    }
    if (remainingMs > END_OF_ITEM_MS) hasSeenItemRunningRef.current = true;

    if (!show || !autoAdvance || !onFinish) return;
    if (hasAdvancedRef.current || !hasSeenItemRunningRef.current) return;
    // Android pauses at the end of a file instead of reporting past it.
    const reachedEnd = remainingMs <= 0;
    const stoppedAtEnd = !isPlaying && remainingMs <= END_OF_ITEM_MS;
    if (!reachedEnd && !stoppedAtEnd) return;
    hasAdvancedRef.current = true;
    onFinish();
  }, [show, autoAdvance, remainingMs, isPlaying, itemId, onFinish, progress]);

  return useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));
};
