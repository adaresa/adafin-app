/**
 * Tide's haptics (design brief §5.4), sparse: what each moment plays, on top
 * of upstream's `useHaptic`, which already respects the "Disable haptic
 * feedback" setting and stays silent on TV. Nothing on scroll or tab change.
 */
import { type HapticFeedbackType, useHaptic } from "@/hooks/useHaptic";

export const TIDE_HAPTICS = {
  /** A segmented control or the reader's page slider changed. */
  select: "selection",
  /** A download or a request started. */
  start: "light",
  /** A download finished, a request was sent, a chapter was finished. */
  done: "success",
} as const satisfies Record<string, HapticFeedbackType>;

export type TideHapticEvent = keyof typeof TIDE_HAPTICS;

/** A function that plays `event`'s haptic, or does nothing where none plays. */
export const useTideHaptic = (event: TideHapticEvent) =>
  useHaptic(TIDE_HAPTICS[event]);
