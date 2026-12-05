import { StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { tide } from "../colors";

const DOT = 6;
const PILL = 18;
const GAP = 6;
const OFF_OPACITY = 0.35;

/**
 * How much of the pill a dot holds: 1 on its own page, 0 a page away, and in
 * between the two neighbours share it, so the row keeps its width. A pull
 * past either end (iOS's bounce) leaves the pill whole on the end page.
 */
export const pageDotFill = (
  position: number,
  index: number,
  count: number,
): number => {
  "worklet";
  return interpolate(
    Math.min(Math.max(position, 0), count - 1),
    [index - 1, index, index + 1],
    [0, 1, 0],
    Extrapolation.CLAMP,
  );
};

function Dot({
  index,
  count,
  position,
}: {
  index: number;
  count: number;
  position: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const fill = pageDotFill(position.value, index, count);
    return {
      width: DOT + (PILL - DOT) * fill,
      opacity: OFF_OPACITY + (1 - OFF_OPACITY) * fill,
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

export interface PageDotsProps {
  count: number;
  /** The pager's place in pages, fractional mid-swipe: its scroll offset over a page's width. */
  position: SharedValue<number>;
  /** The settled page, for the label. */
  index: number;
}

/**
 * A pager's dots. The pill follows `position` on the UI thread, stretching
 * from one dot into the next as the pages move, by finger or by themselves.
 */
export function PageDots({ count, position, index }: PageDotsProps) {
  return (
    <View
      style={styles.dots}
      accessible
      accessibilityLabel={`${index + 1} / ${count}`}
    >
      {Array.from({ length: count }, (_, at) => (
        <Dot key={at} index={at} count={count} position={position} />
      ))}
    </View>
  );
}

export const PAGE_DOTS_HEIGHT = DOT;

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "center", gap: GAP },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: tide.text,
    opacity: OFF_OPACITY,
  },
});
