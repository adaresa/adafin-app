import { type ReactNode, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { clampFraction } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { glass } from "../glass";
import { duration, easing } from "../motion";
import { hairline, layout } from "../space";
import { useReduceMotion } from "../useReduceMotion";
import { useScreenFocused } from "./Entrance";
import { GlassPanel } from "./GlassPanel";
import { TideText } from "./TideText";

const RING_SIZE = 74;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** Below this the round caps would still draw a dot. */
const RING_EMPTY = 0.002;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface StorageSummaryProps {
  used: string;
  lines: string[];
  /** Share of the device's space Adafin uses, for the ring (0–1). */
  fraction: number;
  accessibilityLabel: string;
  children?: ReactNode;
}

/** The top of Downloads. The ring is accent because it is progress. */
export function StorageSummary({
  used,
  lines,
  fraction,
  accessibilityLabel,
  children,
}: StorageSummaryProps) {
  const value = clampFraction(fraction);
  return (
    <GlassPanel radius={glass.radiusLarge} style={styles.card}>
      <View style={styles.inner}>
        <View
          style={styles.top}
          accessible
          accessibilityLabel={accessibilityLabel}
        >
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill='none'
              stroke={tide.track}
              strokeOpacity={0.6}
              strokeWidth={RING_STROKE}
            />
            <UsageArc fraction={value} />
          </Svg>
          <View style={styles.text}>
            <TideText variant='detailTitle' tabular>
              {used}
            </TideText>
            {lines.map((line) => (
              <TideText
                key={line}
                variant='secondary'
                color='text2'
                tabular
                style={styles.line}
              >
                {line}
              </TideText>
            ))}
          </View>
        </View>
        {children ? (
          <>
            <View style={styles.rule} />
            {children}
          </>
        ) : null}
      </View>
    </GlassPanel>
  );
}

/**
 * Fills from empty when it is first seen (Downloads loads behind Home, so not
 * before its screen is in front), and from the old value when usage changes.
 * Under Reduce Motion it is at its value at once.
 */
function UsageArc({ fraction }: { fraction: number }) {
  const reduceMotion = useReduceMotion();
  const focused = useScreenFocused();
  const fill = useSharedValue(reduceMotion ? fraction : 0);
  const seen = useRef(false);

  useEffect(() => {
    if (!focused && !seen.current) return;
    seen.current = true;
    if (reduceMotion) {
      fill.value = fraction;
      return;
    }
    const to = withTiming(fraction, {
      duration: duration.progress,
      easing: easing.standard,
    });
    // From empty, it waits for the screen to be there before filling.
    fill.value = fill.value === 0 ? withDelay(duration.base, to) : to;
  }, [fraction, reduceMotion, focused, fill]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - fill.value),
    strokeOpacity: fill.value > RING_EMPTY ? 1 : 0,
  }));

  return (
    <AnimatedCircle
      cx={RING_SIZE / 2}
      cy={RING_SIZE / 2}
      r={RING_RADIUS}
      fill='none'
      stroke={tide.accent}
      strokeWidth={RING_STROKE}
      strokeLinecap='round'
      strokeDasharray={`${RING_LENGTH} ${RING_LENGTH}`}
      animatedProps={animatedProps}
      transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
    />
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: layout.screenMargin },
  inner: { padding: 18 },
  top: { flexDirection: "row", alignItems: "center", gap: 16 },
  text: { flex: 1, minWidth: 0 },
  line: { marginTop: 4 },
  rule: {
    height: hairline.width,
    backgroundColor: glass.border,
    marginHorizontal: -18,
    marginVertical: 14,
  },
});
