import type React from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  TouchableOpacity,
  type TouchableOpacityProps,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";

interface NextEpisodeCountDownButtonProps extends TouchableOpacityProps {
  onFinish?: () => void;
  onPress?: () => void;
  show: boolean;
  // False: a plain tap target that never advances, for an unreliable trigger
  // (credits metadata).
  autoAdvance?: boolean;
  remainingMs: number;
  isPlaying: boolean;
  itemId?: string | null;
  /** False when a play queue lines up something else, a movie for instance. */
  nextIsEpisode?: boolean;
}

const COUNTDOWN_WINDOW_MS = NEXT_EPISODE_COUNTDOWN_MS;
// Positions come about once a second: the last sample can sit that far short of the end.
const END_OF_ITEM_MS = 1000;
const SAMPLE_MS = 1000;

const NextEpisodeCountDownButton: React.FC<NextEpisodeCountDownButtonProps> = ({
  onFinish,
  onPress,
  show,
  autoAdvance = true,
  remainingMs,
  isPlaying,
  itemId,
  nextIsEpisode = true,
  ...props
}) => {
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

  const animatedStyle = useAnimatedStyle(() => {
    return {
      position: "absolute",
      left: 0,
      top: 0,
      bottom: 0,
      width: `${progress.value * 100}%`,
      backgroundColor: Colors.primary,
    };
  });

  const handlePress = () => {
    if (onPress) {
      onPress();
    }
  };

  const { t } = useTranslation();

  if (!show) {
    return null;
  }

  return (
    <TouchableOpacity
      className='w-32 overflow-hidden rounded-md bg-black/60 border border-neutral-900'
      {...props}
      onPress={handlePress}
    >
      <Animated.View style={animatedStyle} />
      <View className='px-3 py-2'>
        <Text numberOfLines={1} className='text-center text-sm font-bold'>
          {t(nextIsEpisode ? "player.next_episode" : "player.up_next")}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

export default NextEpisodeCountDownButton;
