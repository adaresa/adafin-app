export const CONTROLS_CONSTANTS = {
  TIMEOUT: 4000,
  SCRUB_INTERVAL_MS: 30 * 1000, // 30 seconds in ms
  SCRUB_INTERVAL_TICKS: 10 * 10000000, // 10 seconds in ticks
  TILE_WIDTH: 150,
  PROGRESS_UNIT_MS: 1000, // 1 second in ms
  PROGRESS_UNIT_TICKS: 10000000, // 1 second in ticks
  LONG_PRESS_INITIAL_SEEK: 30,
  LONG_PRESS_ACCELERATION: 1.2,
  LONG_PRESS_MAX_ACCELERATION: 4,
  LONG_PRESS_INTERVAL: 300,
  HOLD_SPEED_DELAY: 500,
  HOLD_SPEED_DIM_OPACITY: 0.2,
  HOLD_SPEED_DIM_DURATION: 300,
  // Progress ticks arrive at most once per second, so the last one before EOF
  // can land anywhere inside the final second — 1.5s guarantees it's caught.
  STILL_WATCHING_EOF_WINDOW_MS: 1500,
} as const;

/** The phone player's chrome; the TV's has its own sizes. */
export const PLAYER_CHROME = {
  /** A round control's target, on Android 48 dp by its guidelines. */
  TARGET: 48,
  SEEK_TARGET: 64,
  PLAY_TARGET: 76,
  /** Under the center controls, so white glyphs hold on a white frame. */
  DISC_OPACITY: 0.5,
  /**
   * The whole frame's dim while the controls show, light because the engine
   * draws the subtitles into the frame and they dim with it. With SHADE_AT_TEXT it keeps
   * the smallest caption (`textBody`) at 4.5:1 on a white frame.
   */
  DIM_OPACITY: 0.12,
  /** The gradients' strength where the controls end, and at the screen's edge. */
  SHADE_AT_TEXT: 0.6,
  SHADE_AT_EDGE: 0.78,
  /** How far a gradient runs past the controls it is under. */
  SHADE_FADE: 72,
  /** Lifts the subtitles past the thick of that gradient, which dims them too. */
  SUBTITLE_GAP: 20,
  /** Sideways, where two lines have to fit under the center controls. */
  SUBTITLE_GAP_WIDE: 8,
  /** At most this far above the middle of the frame, to give them that room. */
  CENTER_LIFT_MAX: 24,
  /** Past the controls' fade, so the subtitles never drop onto them. */
  SUBTITLE_DROP_MS: 320,
  /** The empty part of the chapter name's target, above its text. */
  CHAPTER_INSET: 14,
  /** Wider than this the panel slides in from the right, not from the bottom. */
  PANEL_WIDTH: 400,
  PANEL_WIDE_WIDTH: 620,
  PANEL_MAX_WIDTH: "72%",
  /** Of the window's height, for a panel that comes from the bottom. */
  PANEL_HEIGHT: "68%",
  /** The controls come and go. */
  FADE_MS: 220,
  /** A wait shorter than this shows no spinner. */
  SPINNER_DELAY_MS: 350,
  /** How long a level stays up after the last change of volume or brightness. */
  LEVEL_LINGER_MS: 900,
} as const;

export const SCRUBBER = {
  TARGET: 44,
  TRACK: 4,
  TRACK_ACTIVE: 8,
  KNOB: 14,
  KNOB_ACTIVE: 20,
  PREVIEW_WIDTH: 184,
  /** A finger that rests before it lifts is still a tap. */
  TAP_MS: 5000,
  /** One step of a screen reader's swipe. */
  STEP_MS: 10_000,
} as const;

/** Where the phone's technical info sits from the edges of the frame. */
export const TECHNICAL_INFO_OFFSET = { TOP: 12, LEFT: 28 } as const;
