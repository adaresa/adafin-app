import type { ReactNode } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  type AnimatedStyle,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { withAlpha } from "../colors";
import { type TideHapticEvent, useTideHaptic } from "../haptics";
import { duration, PRESS_SCALE, spring } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const REDUCED_PRESS_OPACITY = 0.7;
const HIGHLIGHT_IN_MS = 60;

/**
 * Tide's one press: the view scales down on a spring while a finger is on it;
 * under Reduce Motion it dims instead. For a view that is pressed through
 * something else's press handling (a header disc around a bar button).
 *
 * With `highlight` (a hex colour) it is a row's press instead: the colour
 * fades in under the finger and out after it, and nothing moves, so it is the
 * same with Reduce Motion on.
 */
export const usePressFeedback = (
  scale: number = PRESS_SCALE,
  highlight?: string,
) => {
  const reduceMotion = useReduceMotion();
  const pressed = useSharedValue(0);
  const from = highlight ? withAlpha(highlight, 0) : undefined;

  const style = useAnimatedStyle(() => {
    if (highlight && from) {
      return {
        backgroundColor: interpolateColor(
          pressed.value,
          [0, 1],
          [from, highlight],
        ),
      };
    }
    return reduceMotion
      ? { opacity: 1 - (1 - REDUCED_PRESS_OPACITY) * pressed.value }
      : { transform: [{ scale: 1 - (1 - scale) * pressed.value }] };
  });

  const animateTo = (value: number) => {
    if (highlight) {
      // In at once, as a cell lights under a finger; out at a cross-fade's pace.
      pressed.value = withTiming(value, {
        duration: value === 1 ? HIGHLIGHT_IN_MS : duration.base,
      });
      return;
    }
    pressed.value = reduceMotion
      ? withTiming(value, { duration: duration.fast })
      : withSpring(value, spring.press);
  };

  return {
    style,
    pressIn: () => animateTo(1),
    pressOut: () => animateTo(0),
  };
};

export interface PressableScaleProps extends Omit<PressableProps, "style"> {
  /** May hold animated styles of the caller's own (a chip's fill). */
  style?: StyleProp<AnimatedStyle<ViewStyle>>;
  children?: ReactNode;
  /** How far it shrinks; `PRESS_SCALE_SMALL` for a small round control. */
  scale?: number;
  /** A haptic with the press, for a press that changes a state. */
  haptic?: TideHapticEvent;
  /**
   * A row's press: this colour (hex) fades in behind it instead of the view
   * scaling. For a full-width row, where a scale would move its edges.
   */
  highlight?: string;
}

export function PressableScale({
  style,
  onPressIn,
  onPressOut,
  onPress,
  scale,
  haptic,
  highlight,
  children,
  ...props
}: PressableScaleProps) {
  const feedback = usePressFeedback(scale, highlight);
  const playHaptic = useTideHaptic(haptic ?? "select");

  return (
    <AnimatedPressable
      onPressIn={(event: GestureResponderEvent) => {
        feedback.pressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        feedback.pressOut();
        onPressOut?.(event);
      }}
      onPress={
        onPress && haptic
          ? (event: GestureResponderEvent) => {
              playHaptic();
              onPress(event);
            }
          : onPress
      }
      style={[style, feedback.style]}
      {...props}
    >
      {children}
    </AnimatedPressable>
  );
}
