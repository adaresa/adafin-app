/** Tide's haptics, on top of `useHaptic`, which respects the disable setting and is silent on TV. */
import { type HapticFeedbackType, useHaptic } from "@/hooks/useHaptic";

export const TIDE_HAPTICS = {
  select: "selection",
  start: "light",
  /** A toggle on a title: Watched, Favorite. */
  toggle: "light",
  done: "success",
} as const satisfies Record<string, HapticFeedbackType>;

export type TideHapticEvent = keyof typeof TIDE_HAPTICS;

export const useTideHaptic = (event: TideHapticEvent) =>
  useHaptic(TIDE_HAPTICS[event]);
