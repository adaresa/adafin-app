import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { useReduceMotion } from "@/design/useReduceMotion";

const MIN_SCALE = 0.35;
/** Each bar's pace and start, so they never move together, and its height at rest. */
const BARS = [
  { duration: 800, delay: 0, rest: 0.5 },
  { duration: 650, delay: 200, rest: 1 },
  { duration: 750, delay: 100, rest: 0.7 },
] as const;
const BAR_WIDTH = 3;

export interface AnimatedEqualizerProps {
  /** Paused, or under Reduce Motion, the bars stand still. */
  playing: boolean;
  color?: string;
  height?: number;
}

function Bar({
  bar,
  moving,
  color,
  height,
}: {
  bar: (typeof BARS)[number];
  moving: boolean;
  color: string;
  height: number;
}) {
  const progress = useSharedValue<number>(bar.rest);

  useEffect(() => {
    if (!moving) {
      cancelAnimation(progress);
      progress.value = withTiming(bar.rest);
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      bar.delay,
      withRepeat(
        withTiming(1, {
          duration: bar.duration,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(progress);
  }, [bar, moving, progress]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { scaleY: interpolate(progress.value, [0, 1], [MIN_SCALE, 1]) },
    ],
  }));

  return (
    <Animated.View
      style={[styles.bar, { height, backgroundColor: color }, style]}
    />
  );
}

/** Three bars beside the song that plays. */
export function AnimatedEqualizer({
  playing,
  color = tide.accentText,
  height = 14,
}: AnimatedEqualizerProps) {
  const reduceMotion = useReduceMotion();
  return (
    <View style={[styles.bars, { height }]}>
      {BARS.map((bar) => (
        <Bar
          key={bar.duration}
          bar={bar}
          moving={playing && !reduceMotion}
          color={color}
          height={height}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { width: BAR_WIDTH, borderRadius: 1, transformOrigin: "bottom" },
});
