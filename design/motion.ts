/** Tide's motion: short springs, progress that fills once, cross-fades under Reduce Motion. */
import { Easing, type WithSpringConfig } from "react-native-reanimated";

export const duration = {
  fast: 160,
  /** A cross-fade, the Reduce Motion stand-in for movement. */
  base: 240,
  progress: 600,
  /** A line drawing itself in. */
  draw: 700,
} as const;

export const easing = {
  standard: Easing.bezier(0.2, 0, 0, 1),
} as const;

export const PRESS_SCALE = 0.97;
/** A round control of about 44 pt, where 0.97 moves a pixel and reads as nothing. */
export const PRESS_SCALE_SMALL = 0.9;

export const pressSpring: WithSpringConfig = {
  damping: 18,
  stiffness: 420,
  mass: 0.6,
};

/** One spring per kind of movement, so the app moves the same way everywhere. */
export const spring = {
  /** Under a finger: quick, no overshoot to speak of. */
  press: pressSpring,
  /** A state arriving (a glyph swapping, a letter landing): one small overshoot. */
  pop: { damping: 13, stiffness: 320, mass: 0.6 },
  /** Something let go, going back to rest. */
  settle: { damping: 16, stiffness: 170, mass: 0.9 },
} as const satisfies Record<string, WithSpringConfig>;

/** Between neighbours that move one after another (letters, rows). */
export const STAGGER_MS = 22;

/** Where a new state's content grows from as it pops in (`StateTransition`). */
export const popFrom = {
  /** A glyph that changes on a tap: a heart filling, a check arriving. */
  glyph: 0.7,
  /** A label or pill: enough to see it arrive, not to jump. */
  label: 0.92,
} as const;

/** A screen's first load (`Entrance`): each part fades in and rises a little, one after another. */
export const entrance = {
  /** How far a part rises into place, in points. */
  rise: 10,
  /** Between the sections of a screen (a row, a list). */
  rowStep: 50,
  /** Between the cells of a grid. */
  cardStep: STAGGER_MS,
  /** The last part to arrive waits no longer than this, however many there are. */
  maxDelay: 300,
} as const;

/** A "New" badge arriving: small enough to pop rather than grow. */
export const BADGE_POP_FROM = 0.6;
