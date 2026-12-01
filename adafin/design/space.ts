/**
 * Tide's space, shape and depth (design brief §5.3). A 4 pt grid; no shadows
 * on content, depth from surface steps and hairlines.
 */
import { StyleSheet, type ViewStyle } from "react-native";
import { tide } from "./colors";

/** The 4 pt grid. */
export const space = {
  xxs: 2,
  xs: 4,
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  xxl: 24,
} as const;

/** Layout distances the screens share. */
export const layout = {
  /** Left and right margin of every screen. */
  screenMargin: 20,
  /** Between posters in a row. */
  cardGap: 12,
  /** Between landscape cards in a row. */
  landscapeGap: 14,
  /** Between chips. */
  chipGap: 8,
  /** Above a section header. */
  sectionGapAbove: 26,
  /** Below a section header. */
  sectionGapBelow: 12,
  /** A unit row's vertical padding. */
  rowPadding: 10,
} as const;

export const radii = {
  /** Posters, stills, covers. */
  image: 9,
  /** A small cover in a list row. */
  imageSmall: 6,
  /** The sharp cover inset in a chapter's blurred thumbnail. */
  inset: 5,
  /** A grouped card. */
  group: 14,
  /** Buttons, chips and badges are capsules. */
  capsule: 999,
} as const;

/** Sizes the components share. */
export const sizes = {
  /** A poster in a horizontal row. */
  posterWidth: 118,
  /** A Continue card. */
  continueWidth: 272,
  /** An Up next card on Watch. */
  upNextWidth: 220,
  /** A unit row's 16:9 thumbnail. */
  unitThumbWidth: 112,
  /** A small cover in a list row. */
  smallCoverWidth: 44,
  /** The primary button. */
  buttonHeight: 50,
  /** Secondary buttons and chips. */
  buttonSmallHeight: 34,
  /** The download control's glyph. */
  downloadGlyph: 26,
  /** The smallest touch target (Apple HIG). */
  minTarget: 44,
  /** Progress bars. */
  progressHeight: 3,
  /** Kind markers and inline glyphs. */
  inlineIcon: 12,
} as const;

/** Image shapes, width over height. */
export const aspect = {
  poster: 2 / 3,
  landscape: 16 / 9,
} as const;

/** The one-pixel line between rows and around cards. */
export const hairline = {
  width: StyleSheet.hairlineWidth,
  color: tide.line,
} as const;

/**
 * Depth. Content is flat; the only shadow is a poster overlapping a hero
 * (detail pages, the request sheet). Glass belongs to system chrome.
 */
export const elevation = {
  flat: {} as ViewStyle,
  overlap: {
    shadowColor: "#000",
    shadowOpacity: 0.55,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  } as ViewStyle,
} as const;
