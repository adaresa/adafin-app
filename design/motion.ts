/**
 * Tide's motion (design brief §5.4): short springs, progress that fills once,
 * and cross-fades instead of movement under Reduce Motion.
 */
import { Easing, type WithSpringConfig } from "react-native-reanimated";

/** Durations in milliseconds. */
export const duration = {
  /** A colour or opacity change on press. */
  fast: 160,
  /** A cross-fade, the Reduce Motion stand-in for movement. */
  base: 240,
  /** A progress bar filling from its old value, a download ring tweening. */
  progress: 600,
} as const;

/** iOS's own ease-out-ish curve for things that settle. */
export const easing = {
  standard: Easing.bezier(0.2, 0, 0, 1),
} as const;

/** The scale a card or button presses down to. */
export const PRESS_SCALE = 0.97;

/** The quick spring back from a press. */
export const pressSpring: WithSpringConfig = {
  damping: 18,
  stiffness: 420,
  mass: 0.6,
};
