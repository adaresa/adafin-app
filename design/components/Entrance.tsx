import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { duration, easing, entrance } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

// What arrives in the same frame staggers from zero, top to bottom (render
// order); a row that loads later starts its own count instead of waiting
// behind the rows that came before it.
let queued = 0;
let resetPending = false;

/** The delay for the next part to arrive in this frame; `step` is how long the one after it waits. */
export const claimEntranceDelay = (step: number): number => {
  const delay = Math.min(queued, entrance.maxDelay);
  queued += step;
  if (!resetPending) {
    resetPending = true;
    requestAnimationFrame(() => {
      queued = 0;
      resetPending = false;
    });
  }
  return delay;
};

/** Asked once, when a part mounts: does it arrive, or is it simply there? */
export type FirstLoad = () => boolean;

/**
 * Whether what mounts now is a screen's first load: true during the render in
 * which `ready` first holds (at mount, or when the skeleton gives way), false
 * before and forever after. So a refetch, a tab switch, a filter change, or a
 * cell a list mounts as it scrolls shows its content without an entrance.
 * A function rather than a value, so a list's `renderItem` can ask it at the
 * time a cell mounts without being made again.
 */
export function useFirstLoad(ready: boolean): FirstLoad {
  const phase = useRef<"waiting" | "entering" | "done">("waiting");
  if (ready && phase.current === "waiting") phase.current = "entering";
  useEffect(() => {
    if (phase.current === "entering") phase.current = "done";
  });
  return useCallback(() => phase.current === "entering", []);
}

/** How long after its mount a part that is arriving has settled; 0 outside one. */
const Settled = createContext(0);

/** For something inside an arriving part (a badge) to come in after it. */
export const useEntranceSettled = () => useContext(Settled);

export interface EntranceProps {
  /** Asked once, at mount (`useFirstLoad`). Later changes are ignored. */
  when: boolean | FirstLoad;
  /** How long the next part waits: `entrance.rowStep` (default) or `cardStep`. */
  step?: number;
  children: ReactNode;
}

/**
 * A part of a screen that fades in and rises into place on the screen's first
 * load, after the parts above it. Anything else renders its children as they
 * are, with no extra view. Under Reduce Motion it only fades, all at once.
 */
export function Entrance({
  when,
  step = entrance.rowStep,
  children,
}: EntranceProps) {
  const [delay] = useState(() =>
    (typeof when === "function" ? when() : when)
      ? claimEntranceDelay(step)
      : null,
  );
  if (delay === null) return children;
  return <Arriving delay={delay}>{children}</Arriving>;
}

function Arriving({ delay, children }: { delay: number; children: ReactNode }) {
  const reduceMotion = useReduceMotion();
  // Decided at mount: the first frame is already hidden, with no JS-to-UI
  // ordering to wait for, and a setting changed mid-entrance can't make it jump.
  const [plan] = useState(() => ({
    rise: reduceMotion ? 0 : entrance.rise,
    delay: reduceMotion ? 0 : delay,
  }));
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      plan.delay,
      withTiming(1, { duration: duration.base, easing: easing.standard }),
    );
  }, [progress, plan]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * plan.rise }],
  }));

  return (
    <Settled.Provider value={plan.delay + duration.base / 2}>
      <Animated.View style={style}>{children}</Animated.View>
    </Settled.Provider>
  );
}

export interface RevealProps {
  /** False while the part is still loading: the placeholder shows. */
  ready: boolean;
  placeholder?: ReactNode;
  step?: number;
  children: ReactNode;
}

/** One part that loads on its own (a Watch shelf): its placeholder, then its content arriving. */
export function Reveal({ ready, placeholder, step, children }: RevealProps) {
  const firstLoad = useFirstLoad(ready);
  if (!ready) return placeholder ?? null;
  return (
    <Entrance when={firstLoad} step={step}>
      {children}
    </Entrance>
  );
}
