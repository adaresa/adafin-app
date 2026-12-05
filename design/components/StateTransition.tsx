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
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  runOnJS,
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
   * The slot's width and height move from the old content's size to the new
   * one's (a pill whose word changes, a button that becomes a pill). Off for
   * contents of one size (a glyph), which costs nothing at rest.
   */
  resize?: boolean;
  /** Which edge stays put while the size changes: the edge the slot sits at. */
  align?: StateTransitionAlign;
  /** The scale the new content grows from, with an overshoot; 1 for none. */
  popFrom?: number;
  /** Read out by a screen reader when the state changes, not when first shown. */
  announce?: string;
  /** The slot's own style; with `resize` it clips to it (give it the content's radius). */
  style?: StyleProp<ViewStyle>;
}

/**
 * Tide's one state change: the old content fades out while the new one fades
 * in, growing from `popFrom` with a small overshoot, and with `resize` the
 * slot's size moves between the two. Under Reduce Motion it is only the
 * cross-fade. At rest it is a plain view around the content: nothing runs
 * until the state changes, so it is fine in long lists.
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
  const [swap, setSwap] = useState<{
    key: string;
    leaving: ReactNode;
    run: number;
  }>({ key: stateKey, leaving: null, run: 0 });
  // What was on screen at the last commit: the content that leaves.
  const shown = useRef<ReactNode>(children);
  // The slot's size at rest, the size a swap starts from.
  const size = useRef<{ width: number; height: number } | null>(null);

  if (stateKey !== swap.key) {
    // A resize needs a size to start from: with none known yet, just swap.
    const canMove = !resize || size.current !== null;
    setSwap({
      key: stateKey,
      leaving: canMove ? shown.current : null,
      run: swap.run + 1,
    });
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

  const measured = useCallback((width: number, height: number) => {
    size.current = { width, height };
  }, []);

  if (swap.leaving === null) {
    return (
      <View
        style={style}
        onLayout={
          resize
            ? (event: LayoutChangeEvent) =>
                measured(
                  event.nativeEvent.layout.width,
                  event.nativeEvent.layout.height,
                )
            : undefined
        }
      >
        {children}
      </View>
    );
  }

  return (
    <Swap
      key={run}
      run={run}
      leaving={swap.leaving}
      from={resize ? size.current : null}
      align={align}
      popFrom={reduceMotion ? 1 : popFrom}
      reduceMotion={reduceMotion}
      style={style}
      onSized={measured}
      onDone={done}
    >
      {children}
    </Swap>
  );
}

/** How much of the swap the old content takes to fade out: it clears the way first. */
const LEAVE_SHARE = 0.6;
/** A box larger than any content a slot holds, laid out around the slot's anchor. */
const ROOM = 1000;

function Swap({
  run,
  leaving,
  from,
  align,
  popFrom,
  reduceMotion,
  style,
  onSized,
  onDone,
  children,
}: {
  run: number;
  leaving: ReactNode;
  /** The size to move from, or null to keep the new content's own size. */
  from: { width: number; height: number } | null;
  align: StateTransitionAlign;
  popFrom: number;
  reduceMotion: boolean;
  style: StyleProp<ViewStyle>;
  onSized: (width: number, height: number) => void;
  onDone: (run: number) => void;
  children: ReactNode;
}) {
  // Fresh values for each swap, so its first frame is already right: the new
  // content hidden, the old one whole, the slot at its old size.
  const progress = useSharedValue(0);
  const width = useSharedValue(from?.width ?? 0);
  const height = useSharedValue(from?.height ?? 0);
  const started = useRef(false);

  const start = useCallback(
    (to: { width: number; height: number } | null) => {
      if (started.current) return;
      started.current = true;
      const timing = { duration: duration.base, easing: easing.standard };
      if (to) {
        onSized(to.width, to.height);
        width.value = reduceMotion ? to.width : withTiming(to.width, timing);
        height.value = reduceMotion ? to.height : withTiming(to.height, timing);
      }
      const end = (finished?: boolean) => {
        "worklet";
        if (finished) runOnJS(onDone)(run);
      };
      progress.value =
        popFrom < 1
          ? withSpring(1, spring.pop, end)
          : withTiming(1, timing, end);
    },
    [onDone, onSized, popFrom, progress, reduceMotion, run, width, height],
  );

  // A slot of one size starts at once; one that resizes, once the new
  // content has a size to move to.
  useEffect(() => {
    if (!from) start(null);
  }, [from, start]);

  const leavingStyle = useAnimatedStyle(() => ({
    opacity: Math.max(1 - Math.min(progress.value, 1) / LEAVE_SHARE, 0),
  }));
  const arrivingStyle = useAnimatedStyle(() => ({
    // The spring overshoots: opacity stops at 1, the scale goes past it.
    opacity: Math.min(progress.value, 1),
    transform: [{ scale: popFrom + (1 - popFrom) * progress.value }],
  }));
  const sizeStyle = useAnimatedStyle(() =>
    from ? { width: width.value, height: height.value } : {},
  );

  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: "no-hide-descendants" as const,
  };

  if (!from) {
    // One size: the new content holds the slot, the old one lies over it.
    return (
      <View style={style}>
        <Animated.View style={arrivingStyle}>{children}</Animated.View>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.centered, leavingStyle]}
          pointerEvents='none'
          {...hidden}
        >
          {leaving}
        </Animated.View>
      </View>
    );
  }

  const room = ROOMS[align];
  return (
    <Animated.View style={[style, styles.clip, sizeStyle]}>
      <Animated.View
        style={[room, leavingStyle]}
        pointerEvents='none'
        {...hidden}
      >
        {leaving}
      </Animated.View>
      <View style={room} pointerEvents='box-none'>
        <Animated.View
          style={arrivingStyle}
          onLayout={(event: LayoutChangeEvent) =>
            start({
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            })
          }
        >
          {children}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

// Each content is laid out in a box far larger than itself, so it keeps its
// own size while the slot is smaller, anchored to the slot's edge or middle.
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
  centered: { alignItems: "center", justifyContent: "center" },
});
