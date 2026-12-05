import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

// One subscription for the whole app and its whole life, however many
// components ask: a list of cards would otherwise each ask the system and
// each listen.
let live: boolean | null = null;
let listening = false;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  if (next === live) return;
  live = next;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!listening) {
    listening = true;
    AccessibilityInfo.addEventListener("reduceMotionChanged", set);
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        // A change heard in the meantime is newer than this answer.
        if (live === null) set(value);
      })
      .catch(() => {});
  }
  return () => {
    listeners.delete(listener);
  };
};

const read = () => live;

/**
 * The system's Reduce Motion setting, live: a component follows it when it
 * changes while the app runs. Reanimated's `useReducedMotion` knows it from
 * the first frame but reads it once at startup, so it is only what this goes
 * by until the system has answered.
 */
export const useReduceMotion = (): boolean => {
  const atStartup = useReducedMotion();
  return useSyncExternalStore(subscribe, read, read) ?? atStartup;
};
