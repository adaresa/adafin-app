import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { tide, withAlpha } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { duration, PRESS_SCALE_SMALL, spring } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { PLAYER_CHROME } from "./constants";

const GLYPH = 42;
/** How far the arrow turns on a tap, in degrees. */
const NUDGE = 32;

// Three quarters of a circle, clockwise from the right to the arrow head on
// top. "Back" is its mirror.
const ARC = "M36.5 21 A15.5 15.5 0 1 1 21 5.5";
const HEAD = "M20.5 0.8 L28 5.5 L20.5 10.2 Z";

interface SeekButtonProps {
  direction: "back" | "forward";
  seconds: number;
  accessibilityLabel: string;
  onPress: () => void;
}

/** Skips by the number it carries: the arrow turns the way the video goes. */
export const SeekButton = ({
  direction,
  seconds,
  accessibilityLabel,
  onPress,
}: SeekButtonProps) => {
  const reduceMotion = useReduceMotion();
  const turn = useSharedValue(0);
  const sign = direction === "forward" ? 1 : -1;
  const arrow = useAnimatedStyle(() => ({
    transform: [{ scaleX: sign }, { rotate: `${turn.value * NUDGE}deg` }],
  }));

  return (
    <PressableScale
      onPress={() => {
        if (!reduceMotion) {
          turn.value = withSequence(
            withTiming(1, { duration: duration.fast }),
            withSpring(0, spring.settle),
          );
        }
        onPress();
      }}
      scale={PRESS_SCALE_SMALL}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      style={styles.target}
    >
      <Animated.View style={[styles.arrow, arrow]}>
        <Svg width={GLYPH} height={GLYPH} viewBox='0 0 42 42'>
          <Path
            d={ARC}
            stroke={tide.text}
            strokeWidth={2.4}
            strokeLinecap='round'
            fill='none'
          />
          <Path d={HEAD} fill={tide.text} />
        </Svg>
      </Animated.View>
      <View pointerEvents='none' style={styles.number}>
        <TideText
          variant='secondary'
          tabular
          allowFontScaling={false}
          style={styles.numberText}
        >
          {seconds}
        </TideText>
      </View>
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  target: {
    width: PLAYER_CHROME.SEEK_TARGET,
    height: PLAYER_CHROME.SEEK_TARGET,
    borderRadius: PLAYER_CHROME.SEEK_TARGET / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(tide.reader, PLAYER_CHROME.DISC_OPACITY),
  },
  arrow: { width: GLYPH, height: GLYPH },
  number: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  numberText: { fontWeight: "700" },
});
