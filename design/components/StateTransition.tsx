import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  LinearTransition,
  runOnJS,
  runOnUI,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { duration, easing, spring } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

export type StateTransitionAlign = "start" | "center" | "end";

export interface StateTransitionProps {
  /** Names the state on show. A change swaps the content; nothing else does. */
  stateKey: string;
  children: ReactNode;
  /**
   * The slot's size moves from the old content's size to the new one's (a
   * pill whose word changes, a button that becomes a pill), clipping both to
   * it meanwhile. Off for contents of one size (a glyph).
   */
  resize?: boolean;
  /** With `resize`, which edge the old content keeps to while it fades. */
  align?: StateTransitionAlign;
  /** The scale the new content grows from, with an overshoot; 1 for none. */
  popFrom?: number;
  /** Read out by a screen reader when the state changes, not when first shown. */
  announce?: string;
  /** The slot's own style; with `resize` give it the content's radius, for the clip. */
  style?: StyleProp<ViewStyle>;
}

interface Swap {
  key: string;
  /** The content on its way out, laid over the new one, or null at rest. */
  leaving: ReactNode;
  run: number;
  /** How far each content is shown as the swap starts: 1 and 0 from rest, the swap's own point when one is cut short. */
  leaveFrom: number;
  arriveFrom: number;
}

const SIZE_TRANSITION = LinearTransition.duration(duration.base).easing(
  easing.standard,
);

/**
 * Tide's one state change: the old content fades out while the new one fades
 * in, growing from `popFrom` with a small overshoot, and with `resize` the
 * slot's size moves between the two. Under Reduce Motion it is only the
 * cross-fade. The content always sits in the same place in the tree, so a
 * swap never mounts it again; the old one is a copy laid over it. At rest
 * nothing runs, so it is fine in long lists.
 */
export function StateTransition({
  stateKey,
  children,
  resize = false,
  align = "center",
  popFrom = 1,
  announce,
  style,
}: StateTransitionProps) {
  const reduceMotion = useReduceMotion();
  // How far the content on show has arrived: 1 at rest.
  const arrive = useSharedValue(1);
  const [swap, setSwap] = useState<Swap>({
    key: stateKey,
    leaving: null,
    run: 0,
    leaveFrom: 1,
    arriveFrom: 0,
  });
  // From a swap's first render until the UI thread has taken its start, the
  // new content is held hidden: the shared value still says "arrived".
  const [held, setHeld] = useState(0);
  // What was on screen at the last commit: the content that leaves.
  const shown = useRef<ReactNode>(children);

  if (stateKey !== swap.key) {
    // A swap cut short starts the next from where it had got to, so a quick
    // second change reverses smoothly instead of starting over.
    const reached = swap.leaving === null ? 1 : Math.min(arrive.value, 1);
    setSwap({
      key: stateKey,
      leaving: shown.current,
      run: swap.run + 1,
      leaveFrom: reached,
      arriveFrom: 1 - reached,
    });
    setHeld(swap.run + 1);
  }

  useLayoutEffect(() => {
    shown.current = children;
  });

  const run = swap.run;
  // Only a new state is read out, not a new wording of the same one.
  useEffect(() => {
    if (run > 0 && announce) {
      AccessibilityInfo.announceForAccessibility(announce);
    }
  }, [run]);

  const done = useCallback((finished: number) => {
    setSwap((current) =>
      current.run === finished ? { ...current, leaving: null } : current,
    );
  }, []);
  const started = useCallback((startedRun: number) => {
    setHeld((current) => (current === startedRun ? 0 : current));
  }, []);

  const pop = reduceMotion ? 1 : popFrom;
  const arrivingStyle = useAnimatedStyle(() => ({
    // A spring overshoots: opacity stops at 1, the scale goes past it.
    opacity: Math.min(arrive.value, 1),
    transform: [{ scale: pop + (1 - pop) * arrive.value }],
  }));

  const moving = swap.leaving !== null;
  return (
    <Animated.View
      layout={resize && !reduceMotion ? SIZE_TRANSITION : undefined}
      style={[style, moving && resize && styles.clip]}
    >
      <Animated.View style={arrivingStyle}>
        <View style={held ? styles.hidden : undefined}>{children}</View>
      </Animated.View>
      {moving ? (
        <Leaving
          key={run}
          run={run}
          arrive={arrive}
          leaveFrom={swap.leaveFrom}
          arriveFrom={swap.arriveFrom}
          pop={pop}
          room={resize ? ROOMS[align] : styles.over}
          onStarted={started}
          onDone={done}
        >
          {swap.leaving}
        </Leaving>
      ) : null}
    </Animated.View>
  );
}

/** How much of the swap the old content takes to fade out: it clears the way first. */
const LEAVE_SHARE = 0.6;
/** A box larger than any content a slot holds, laid out around the slot's anchor. */
const ROOM = 1000;

/**
 * The old content, over the new, for one swap. Its own values start where the
 * swap does, so its first frame is already right; it starts the new content's
 * arrival on the UI thread.
 */
function Leaving({
  run,
  arrive,
  leaveFrom,
  arriveFrom,
  pop,
  room,
  onStarted,
  onDone,
  children,
}: {
  run: number;
  arrive: SharedValue<number>;
  leaveFrom: number;
  arriveFrom: number;
  pop: number;
  room: ViewStyle;
  onStarted: (run: number) => void;
  onDone: (run: number) => void;
  children: ReactNode;
}) {
  const progress = useSharedValue(0);
  // It keeps the size it had when it began to leave.
  const scale = pop + (1 - pop) * leaveFrom;

  useEffect(() => {
    runOnUI(() => {
      const timing = { duration: duration.base, easing: easing.standard };
      const end = (finished?: boolean) => {
        "worklet";
        if (finished) runOnJS(onDone)(run);
      };
      arrive.value = arriveFrom;
      arrive.value =
        pop < 1 ? withSpring(1, spring.pop, end) : withTiming(1, timing, end);
      progress.value = withTiming(1, timing);
      runOnJS(onStarted)(run);
    })();
  }, [arrive, arriveFrom, onDone, onStarted, pop, progress, run]);

  const style = useAnimatedStyle(() => ({
    opacity: leaveFrom * Math.max(1 - progress.value / LEAVE_SHARE, 0),
  }));

  return (
    <Animated.View
      style={[room, style]}
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View style={{ transform: [{ scale }] }}>{children}</View>
    </Animated.View>
  );
}

// The old content is laid out in a box far larger than itself, so it keeps
// its own size while the slot is smaller, anchored to the slot's edge or middle.
const vertical = {
  position: "absolute",
  top: "50%",
  height: ROOM,
  marginTop: -ROOM / 2,
  width: ROOM,
  justifyContent: "center",
} as const;

const ROOMS: Record<StateTransitionAlign, ViewStyle> = {
  start: { ...vertical, left: 0, alignItems: "flex-start" },
  center: {
    ...vertical,
    left: "50%",
    marginLeft: -ROOM / 2,
    alignItems: "center",
  },
  end: { ...vertical, right: 0, alignItems: "flex-end" },
};

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  hidden: { opacity: 0 },
  over: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
