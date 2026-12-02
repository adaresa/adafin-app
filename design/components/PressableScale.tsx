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
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { duration, PRESS_SCALE, pressSpring } from "../motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** How far a press dims under Reduce Motion, where nothing scales. */
const REDUCED_PRESS_OPACITY = 0.7;

export interface PressableScaleProps extends Omit<PressableProps, "style"> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/**
 * Tide's press (design brief §5.4): the content scales to 0.97 on a quick
 * spring. Under Reduce Motion it dims instead.
 */
export function PressableScale({
  style,
  onPressIn,
  onPressOut,
  children,
  ...props
}: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - (1 - REDUCED_PRESS_OPACITY) * pressed.value }
      : { transform: [{ scale: 1 - (1 - PRESS_SCALE) * pressed.value }] },
  );

  const animateTo = (value: number) => {
    pressed.value = reduceMotion
      ? withTiming(value, { duration: duration.fast })
      : withSpring(value, pressSpring);
  };

  return (
    <AnimatedPressable
      onPressIn={(event: GestureResponderEvent) => {
        animateTo(1);
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        animateTo(0);
        onPressOut?.(event);
      }}
      style={[style, animatedStyle]}
      {...props}
    >
      {children}
    </AnimatedPressable>
  );
}
