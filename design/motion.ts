/** Tide's motion: short springs, progress that fills once, cross-fades under Reduce Motion. */
import { Easing, type WithSpringConfig } from "react-native-reanimated";

export const duration = {
  fast: 160,
  /** A cross-fade, the Reduce Motion stand-in for movement. */
  base: 240,
  progress: 600,
} as const;

export const easing = {
  standard: Easing.bezier(0.2, 0, 0, 1),
} as const;

export const PRESS_SCALE = 0.97;

export const pressSpring: WithSpringConfig = {
  damping: 18,
  stiffness: 420,
  mass: 0.6,
};
