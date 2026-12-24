import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { duration, easing, entrance } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

// What arrives in the same frame staggers from zero, top to bottom; a row that
// loads later starts its own count instead of waiting behind the rows that
// came before it.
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

// Parts that start together get their turns in the order they mounted, which
// is top to bottom: their starts come from several gates (a screen's, each
// shelf's), whose effects run children first.
let mountCount = 0;
type Start = { seq: number; step: number; start: (delay: number) => void };
const starting: Start[] = [];
let flushQueued = false;

const startInTurn = (entry: Start) => {
  starting.push(entry);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => {
    flushQueued = false;
    const batch = starting.splice(0).sort((a, b) => a.seq - b.seq);
    for (const { step, start } of batch) start(claimEntranceDelay(step));
  });
};

// Whether the screen is in front. Tab roots load at launch, behind Home: their
// first load waits until someone looks at them. Outside a screen that says, a
// part counts as seen.
const ScreenFocus = createContext(true);

/** Says whether the screen around it is in front (`useIsFocused`). */
export function EntranceScreen({
  focused,
  children,
}: {
  focused: boolean;
  children: ReactNode;
}) {
  return (
    <ScreenFocus.Provider value={focused}>{children}</ScreenFocus.Provider>
  );
}

/** Whether the screen around it is in front. */
export const useScreenFocused = () => useContext(ScreenFocus);

type Phase = "waiting" | "entering" | "done";

/** A screen's first load, as the parts arriving in it see it. */
export interface FirstLoad {
  phase: () => Phase;
  /** Called once when the first load starts, with parts that mounted before it waiting. */
  onStart: (start: () => void) => () => void;
}

/**
 * A screen's first load: it starts in the render where `ready` first holds
 * while the screen is in front, and is over after that render. Parts that
 * mounted before it (the data came while the screen was behind) wait, hidden,
 * and start with it. Parts that mount after it (a refetch, a filter change, a
 * tab switch, a cell scrolled to) show their content without an entrance.
 */
export function useFirstLoad(ready: boolean): FirstLoad {
  const focused = useContext(ScreenFocus);
  const [gate] = useState(() => {
    let phase: Phase = "waiting";
    const waiting = new Set<() => void>();
    return {
      phase: () => phase,
      onStart: (start: () => void) => {
        waiting.add(start);
        return () => {
          waiting.delete(start);
        };
      },
      open: () => {
        if (phase === "waiting") phase = "entering";
      },
      started: () => {
        if (phase !== "entering") return;
        // In mount order, which is top to bottom.
        for (const start of waiting) start();
        waiting.clear();
        phase = "done";
      },
    };
  });
  if (ready && focused) gate.open();
  useLayoutEffect(() => {
    gate.started();
  });
  return gate;
}

/**
 * How long after its mount a part arriving around it has settled: 0 outside
 * one, null while the part still waits for its screen.
 */
const Settled = createContext<number | null>(0);

/** For something inside an arriving part (a badge) to come in after it. */
export const useEntranceSettled = () => useContext(Settled);

export interface EntranceProps {
  /** The screen's first load (`useFirstLoad`), or a plain yes or no. */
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
  // Decided once, at mount.
  const [arrives] = useState<"now" | "later" | "no">(() => {
    if (typeof when === "boolean") return when ? "now" : "no";
    const phase = when.phase();
    return phase === "entering" ? "now" : phase === "waiting" ? "later" : "no";
  });
  // A browser shows it at once: Reanimated leaves some of these parts hidden there.
  if (arrives === "no" || Platform.OS === "web") return children;
  return (
    <Arriving
      gate={arrives === "later" && typeof when !== "boolean" ? when : null}
      step={step}
    >
      {children}
    </Arriving>
  );
}

function Arriving({
  gate,
  step,
  children,
}: {
  gate: FirstLoad | null;
  step: number;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const [seq] = useState(() => mountCount++);
  // Null until its turn is given (and while its screen's first load hasn't
  // started): the part stays hidden.
  const [delay, setDelay] = useState<number | null>(null);
  const asked = useRef(false);
  useLayoutEffect(() => {
    let live = true;
    const ask = () => {
      if (asked.current) return;
      asked.current = true;
      startInTurn({
        seq,
        step,
        start: (given) => {
          if (live) setDelay(given);
        },
      });
    };
    const stop = gate?.onStart(ask);
    if (!gate) ask();
    return () => {
      live = false;
      stop?.();
    };
  }, [gate, seq, step]);

  // Decided at mount: the first frame is already hidden, with no JS-to-UI
  // ordering to wait for, and a setting changed mid-entrance can't make it jump.
  const [rise] = useState(() => (reduceMotion ? 0 : entrance.rise));
  const progress = useSharedValue(0);

  useEffect(() => {
    if (delay === null) return;
    progress.value = withDelay(
      rise === 0 ? 0 : delay,
      withTiming(1, { duration: duration.base, easing: easing.standard }),
    );
  }, [progress, delay, rise]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * rise }],
  }));

  return (
    <Settled.Provider
      value={
        delay === null ? null : (rise === 0 ? 0 : delay) + duration.base / 2
      }
    >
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
