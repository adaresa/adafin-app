import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { tide } from "../colors";
import { duration, easing } from "../motion";
import { useReduceMotion } from "../useReduceMotion";

/** The drawing's own box: two waves, 60 × 17. */
const VIEW_WIDTH = 60;
const VIEW_HEIGHT = 17;
const FRONT_Y = 6;
const BACK_Y = 12;
const BACK_OPACITY = 0.55;
const STROKE = 1.6;

const round = (value: number) => {
  "worklet";
  return Math.round(value * 100) / 100;
};

/**
 * One line of the wave, each of its four arcs at its own height. With every
 * height at 1 it is the logo's wave exactly.
 */
export const wavePath = (
  y: number,
  a: number,
  b: number,
  c: number,
  d: number,
): string => {
  "worklet";
  return `M2 ${y}c6 ${round(-4 * a)} 10 ${round(-4 * a)} 14 0s9 ${round(4 * b)} 14 0 10 ${round(-4 * c)} 14 0 9 ${round(4 * d)} 14 0`;
};

export interface WaveProps {
  width?: number;
  color?: string;
}

/** The brand motif: at most once per screen, never on artwork. */
export function Wave({ width = VIEW_WIDTH, color = tide.text3 }: WaveProps) {
  return (
    <Svg
      width={width}
      height={(width * VIEW_HEIGHT) / VIEW_WIDTH}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      fill='none'
      stroke={color}
      strokeWidth={STROKE}
      strokeLinecap='round'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Path d={wavePath(FRONT_Y, 1, 1, 1, 1)} />
      <Path d={wavePath(BACK_Y, 1, 1, 1, 1)} opacity={BACK_OPACITY} />
    </Svg>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Room above and below the drawing for arcs taller than the logo's. */
const HEADROOM = 7;

/** The wave draws itself in over the last stretch of the page: from here, about where it comes out from under the tab bar, */
const DRAW_FROM_GAP = 60;
/** to here, a little before the end. */
const DRAW_DONE_GAP = 6;
/** The page counts as landed on its end within this. */
const LANDED_GAP = 1;
/** A landing at this many points a frame ripples at full strength. */
const LANDING_FULL_SPEED = 36;
/** A pull past the end (iOS's bounce) of this many points is a full one. */
const PULL_FULL = 90;
/** How much taller the arcs get, and how much wider the wave, at a full pull. */
const PULL_LIFT = 0.9;
const PULL_STRETCH = 0.16;
/** How far a full ripple moves an arc's height either way. */
const RIPPLE_LIFT = 0.75;
/** Each arc follows the one before it by this much of a turn. */
const RIPPLE_LAG = 1.25;
const RIPPLE_TURNS = 2.5;
const RIPPLE_RISE_MS = 140;
const RIPPLE_MS = 1300;
const MIN_RIPPLE = 0.3;
/** A drifting wave's arcs rise and fall this much of their height, */
const DRIFT_LIFT = 0.22;
/** one slow swell along the wave in this long, */
const DRIFT_MS = 7000;
/** and it eases into the drift over this long. */
const DRIFT_IN_MS = 1800;

/** How far past its end the page is pulled, 0 to 1. */
const pullShare = (gap: number) => {
  "worklet";
  return Math.min(Math.max(-gap, 0), PULL_FULL) / PULL_FULL;
};

/**
 * How much of the wave is drawn: all of it at the page's end, none while the
 * end is still a stretch away, and never more than `draw` allows.
 */
export const drawnShare = (gap: number, draw: number) => {
  "worklet";
  const scrolled = (DRAW_FROM_GAP - gap) / (DRAW_FROM_GAP - DRAW_DONE_GAP);
  return Math.min(draw, Math.min(Math.max(scrolled, 0), 1));
};

/** A line with the pull's lift, the ripple's turn and the drift's swell in its arcs. */
const livePath = (
  y: number,
  first: number,
  gap: number,
  energy: number,
  turn: number,
  sway: number,
  drift: number,
) => {
  "worklet";
  const rest = 1 + PULL_LIFT * pullShare(gap);
  const arc = (index: number) => {
    const lag = (first + index) * RIPPLE_LAG;
    return (
      rest +
      energy * RIPPLE_LIFT * Math.sin(turn - lag) +
      sway * DRIFT_LIFT * Math.sin(drift - lag)
    );
  };
  return wavePath(y, arc(0), arc(1), arc(2), arc(3));
};

export interface LiveWaveProps extends WaveProps {
  /**
   * How far the page is from its end, below zero while it is pulled past it
   * (`useTabRootScroll`). The wave draws itself in with the last stretch of
   * the scroll, ripples when the page lands on its end, and rises with a pull
   * past it.
   */
  endGap?: SharedValue<number>;
  /** Draws itself in when it appears, with one ripple (an empty state). */
  drawIn?: boolean;
  /**
   * Swells slowly along its length while true, and holds still where it is
   * while false: give it whether its screen is in front and the app is.
   */
  drift?: boolean;
}

function MovingWave({
  width = VIEW_WIDTH,
  color = tide.text3,
  endGap,
  drawIn = false,
  drift = false,
}: LiveWaveProps) {
  const still = useSharedValue(0);
  const far = endGap ?? still;
  // Only the last stretch before the end and a pull past it matter here, so
  // the wave hears nothing of the scroll while the page is anywhere else.
  const gap = useDerivedValue(() =>
    Math.min(Math.max(far.value, -PULL_FULL), DRAW_FROM_GAP),
  );
  const draw = useSharedValue(drawIn ? 0 : 1);
  const energy = useSharedValue(0);
  const turn = useSharedValue(0);
  const peakPull = useSharedValue(0);
  const sway = useSharedValue(0);
  const swell = useSharedValue(0);

  const ripple = (strength: number) => {
    "worklet";
    if (strength <= energy.value) return;
    energy.value = withSequence(
      withTiming(strength, { duration: RIPPLE_RISE_MS }),
      withTiming(0, { duration: RIPPLE_MS, easing: Easing.out(Easing.quad) }),
    );
    turn.value = 0;
    turn.value = withTiming(RIPPLE_TURNS * 2 * Math.PI, {
      duration: RIPPLE_RISE_MS + RIPPLE_MS,
      easing: Easing.out(Easing.quad),
    });
  };

  useEffect(() => {
    if (!drawIn) return;
    draw.value = withTiming(1, {
      duration: duration.draw,
      easing: easing.standard,
    });
    energy.value = withSequence(
      withTiming(0.5, { duration: RIPPLE_RISE_MS }),
      withTiming(0, { duration: RIPPLE_MS, easing: Easing.out(Easing.quad) }),
    );
    turn.value = withTiming(RIPPLE_TURNS * 2 * Math.PI, {
      duration: RIPPLE_RISE_MS + RIPPLE_MS,
      easing: Easing.out(Easing.quad),
    });
  }, []);

  useEffect(() => {
    if (!drift) {
      cancelAnimation(swell);
      return;
    }
    sway.value = withTiming(1, {
      duration: DRIFT_IN_MS,
      easing: Easing.inOut(Easing.quad),
    });
    // On from where it stopped; each round ends where the next one starts.
    const from = swell.value % (2 * Math.PI);
    swell.value = from;
    swell.value = withRepeat(
      withTiming(from + 2 * Math.PI, {
        duration: DRIFT_MS,
        easing: Easing.linear,
      }),
      -1,
    );
    return () => cancelAnimation(swell);
  }, [drift, sway, swell]);

  useAnimatedReaction(
    () => gap.value,
    (now, before) => {
      if (before === null || now === before) return;
      if (before > LANDED_GAP && now <= LANDED_GAP) {
        ripple(
          Math.min(
            Math.max((before - now) / LANDING_FULL_SPEED, MIN_RIPPLE),
            1,
          ),
        );
      }
      // Let go after a pull past the end: it rings as it settles.
      const pull = Math.max(0, -now);
      if (pull > peakPull.value) peakPull.value = pull;
      if (pull < LANDED_GAP && peakPull.value > 6) {
        ripple(Math.min(Math.max(peakPull.value / PULL_FULL, MIN_RIPPLE), 1));
        peakPull.value = 0;
      }
    },
  );

  // Each reads its shared values itself: Reanimated follows only the ones a
  // style or props worklet names, not those a helper it calls reads.
  const front = useAnimatedProps(() => ({
    d: livePath(
      FRONT_Y,
      0,
      gap.value,
      energy.value,
      turn.value,
      sway.value,
      swell.value,
    ),
  }));
  const back = useAnimatedProps(() => ({
    d: livePath(
      BACK_Y,
      1,
      gap.value,
      energy.value,
      turn.value,
      sway.value,
      swell.value,
    ),
  }));
  const stretch = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + PULL_STRETCH * pullShare(gap.value) }],
  }));
  // Drawn from the left: a window over the drawing that opens to its width.
  const reveal = useAnimatedStyle(() => ({
    width: drawnShare(gap.value, draw.value) * width,
  }));

  const unit = width / VIEW_WIDTH;
  return (
    // The layout box stays the still wave's; the drawing has headroom past it.
    <View
      style={{ width, height: VIEW_HEIGHT * unit }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Animated.View
        style={[styles.live, { top: -HEADROOM * unit, width }, stretch]}
        pointerEvents='none'
      >
        <Animated.View style={[styles.reveal, reveal]}>
          <Svg
            width={width}
            height={(VIEW_HEIGHT + 2 * HEADROOM) * unit}
            viewBox={`0 ${-HEADROOM} ${VIEW_WIDTH} ${VIEW_HEIGHT + 2 * HEADROOM}`}
            fill='none'
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap='round'
          >
            <AnimatedPath animatedProps={front} />
            <AnimatedPath animatedProps={back} opacity={BACK_OPACITY} />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/**
 * The wave with some life in it, all on the UI thread. Under Reduce Motion it
 * is the still wave.
 */
export function LiveWave(props: LiveWaveProps) {
  const reduceMotion = useReduceMotion();
  return reduceMotion ? (
    <Wave width={props.width} color={props.color} />
  ) : (
    <MovingWave {...props} />
  );
}

const styles = StyleSheet.create({
  live: { position: "absolute", left: 0 },
  reveal: { overflow: "hidden" },
});
