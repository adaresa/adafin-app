import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

// One subscription for the whole app, however many components ask: a list of
// cards would otherwise each ask the system and each listen.
let reduce = false;
let subscription: { remove: () => void } | null = null;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  if (next === reduce) return;
  reduce = next;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!subscription) {
    subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      set,
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (subscription) set(value);
      })
      .catch(() => {});
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      subscription?.remove();
      subscription = null;
    }
  };
};

const read = () => reduce;

/**
 * The system's Reduce Motion setting, live: a component follows it when it
 * changes while the app runs. Reanimated's `useReducedMotion` reads it once at
 * startup, so Tide does not use it.
 */
export const useReduceMotion = (): boolean =>
  useSyncExternalStore(subscribe, read, read);
