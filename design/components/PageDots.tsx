import { Pressable, StyleSheet, View } from "react-native";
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
/** How far above and below a dot a tap still reaches it. */
const TAP_REACH = 14;

/**
 * How much of the pill a dot holds: 1 on its own page, 0 a page away, and in
 * between the two neighbours share it, so the row keeps its width. A pager
 * that loops shares it between the last dot and the first as it goes round;
 * one that doesn't leaves it whole on the end page through a pull past
 * either end (iOS's bounce).
 */
export const pageDotFill = (
  position: number,
  index: number,
  count: number,
  loops = false,
): number => {
  "worklet";
  if (loops) {
    // The way round to this dot that is shorter.
    let apart = (((position - index) % count) + count) % count;
    if (apart > count / 2) apart -= count;
    return Math.max(0, 1 - Math.abs(apart));
  }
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
  loops,
}: {
  index: number;
  count: number;
  position: SharedValue<number>;
  loops: boolean;
}) {
  const style = useAnimatedStyle(() => {
    const fill = pageDotFill(position.value, index, count, loops);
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
  /** The pager slides round from the last page to the first, so the pill does too. */
  loops?: boolean;
  /**
   * Stepping on from the last page picks the first, and back from the first
   * picks the last, whether or not the pager slides round itself.
   */
  wraps?: boolean;
  /**
   * Makes the dots a control: a tap on a dot picks its page, and a screen
   * reader can step through the pages (swipe up or down on the row).
   */
  onSelect?: (page: number) => void;
  /** What the row is, for a screen reader, when it is a control. */
  accessibilityLabel?: string;
}

/**
 * A pager's dots. The pill follows `position` on the UI thread, stretching
 * from one dot into the next as the pages move, by finger or by themselves.
 */
export function PageDots({
  count,
  position,
  index,
  loops = false,
  wraps = loops,
  onSelect,
  accessibilityLabel,
}: PageDotsProps) {
  const page = `${index + 1} / ${count}`;
  const step = (by: number) => {
    const next = index + by;
    if (wraps) onSelect?.((next + count) % count);
    else if (next >= 0 && next < count) onSelect?.(next);
  };
  return (
    <View
      style={styles.dots}
      // A control's row lets its dots take taps and nothing else, so a
      // swipe that starts beside them still reaches the pager below.
      pointerEvents={onSelect ? "box-none" : "auto"}
      accessible
      accessibilityLabel={onSelect ? accessibilityLabel : page}
      accessibilityRole={onSelect ? "adjustable" : undefined}
      accessibilityValue={onSelect ? { text: page } : undefined}
      accessibilityActions={
        onSelect
          ? [{ name: "increment" as const }, { name: "decrement" as const }]
          : undefined
      }
      onAccessibilityAction={({ nativeEvent }) =>
        step(nativeEvent.actionName === "increment" ? 1 : -1)
      }
    >
      {Array.from({ length: count }, (_, at) =>
        onSelect ? (
          <Pressable
            key={at}
            onPress={() => onSelect(at)}
            hitSlop={{ top: TAP_REACH, bottom: TAP_REACH }}
            style={styles.tap}
          >
            <Dot index={at} count={count} position={position} loops={loops} />
          </Pressable>
        ) : (
          <View key={at} style={styles.tap}>
            <Dot index={at} count={count} position={position} loops={loops} />
          </View>
        ),
      )}
    </View>
  );
}

export const PAGE_DOTS_HEIGHT = DOT;

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "center" },
  // Half the gap on each side, so a tap anywhere between two dots reaches one.
  tap: { paddingHorizontal: GAP / 2 },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: tide.text,
    opacity: OFF_OPACITY,
  },
});
