import type { ReactNode } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { type TideHapticEvent, useTideHaptic } from "../haptics";
import { duration, PRESS_SCALE, spring } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const REDUCED_PRESS_OPACITY = 0.7;

/**
 * Tide's one press: the view scales down on a spring while a finger is on it;
 * under Reduce Motion it dims instead. For a view that is pressed through
 * something else's press handling (a header disc around a bar button).
 */
export const usePressFeedback = (scale: number = PRESS_SCALE) => {
  const reduceMotion = useReduceMotion();
  const pressed = useSharedValue(0);

  const style = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - (1 - REDUCED_PRESS_OPACITY) * pressed.value }
      : { transform: [{ scale: 1 - (1 - scale) * pressed.value }] },
  );

  const animateTo = (value: number) => {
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
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** How far it shrinks; `PRESS_SCALE_SMALL` for a small round control. */
  scale?: number;
  /** A haptic with the press, for a press that changes a state. */
  haptic?: TideHapticEvent;
}

export function PressableScale({
  style,
  onPressIn,
  onPressOut,
  onPress,
  scale,
  haptic,
  children,
  ...props
}: PressableScaleProps) {
  const feedback = usePressFeedback(scale);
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
