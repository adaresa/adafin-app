import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { tide } from "@/design/colors";
import { useReduceMotion } from "@/design/useReduceMotion";

/** How much of the screen the water takes, from the bottom. */
const SEA_SHARE = 0.24;

/** The water's tint at the bottom of the screen, where every wave ends. */
const DEEP_TINT = 0.09;

/** From the back wave to the front one: each nearer, lower and quicker, with a clearer crest. */
const SWELLS = [
  { top: 0, height: 15, length: 420, tint: 0.015, crossMs: 46_000 },
  { top: 0.24, height: 12, length: 330, tint: 0.03, crossMs: 34_000 },
  { top: 0.5, height: 9, length: 260, tint: 0.045, crossMs: 24_000 },
] as const;

/** A wave's crest line repeated past both edges, closed along the bottom. */
export const swellPath = (
  width: number,
  height: number,
  length: number,
  crest: number,
): string => {
  const waves = Math.ceil(width / length) + 1;
  const quarter = length / 4;
  let path = `M0 ${crest}`;
  for (let wave = 0; wave < waves; wave++) {
    path += `q${quarter} ${-crest} ${quarter * 2} 0t${quarter * 2} 0`;
  }
  return `${path}V${height}H0Z`;
};

function Swell({
  width,
  seaHeight,
  top,
  height: crest,
  length,
  tint,
  crossMs,
}: (typeof SWELLS)[number] & { width: number; seaHeight: number }) {
  const reduceMotion = useReduceMotion();
  const travel = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    // One wavelength, then again from the start: the join can't be seen.
    travel.value = 0;
    travel.value = withRepeat(
      withTiming(-length, { duration: crossMs, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(travel);
  }, [reduceMotion, travel, length, crossMs]);
  const drift = useAnimatedStyle(() => ({
    transform: [{ translateX: travel.value }],
  }));

  const height = seaHeight * (1 - top);
  const drawn = (Math.ceil(width / length) + 1) * length;
  return (
    <Animated.View style={[styles.swell, drift]}>
      <Svg width={drawn} height={height}>
        {/* Faint at the crest, so the bands rise out of the page without an edge. */}
        <Defs>
          <LinearGradient id={`swell-${length}`} x1='0' y1='0' x2='0' y2='1'>
            <Stop offset='0' stopColor={tide.accent} stopOpacity={tint} />
            <Stop offset='1' stopColor={tide.accent} stopOpacity={DEEP_TINT} />
          </LinearGradient>
        </Defs>
        <Path
          d={swellPath(width, height, length, crest)}
          fill={`url(#swell-${length})`}
        />
      </Svg>
    </Animated.View>
  );
}

/**
 * The water the Adafin fin comes out of, along the bottom of the sign-in
 * screens. It drifts slowly, and holds still under Reduce Motion.
 */
export function Sea() {
  const { width, height } = useWindowDimensions();
  const seaHeight = Math.round(height * SEA_SHARE);
  return (
    <View
      style={[styles.sea, { height: seaHeight }]}
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {SWELLS.map((swell) => (
        <Swell
          key={swell.length}
          {...swell}
          width={width}
          seaHeight={seaHeight}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sea: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },
  swell: { position: "absolute", left: 0, bottom: 0 },
});
