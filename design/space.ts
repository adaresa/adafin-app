/** Tide's space, shape and depth: a 4 pt grid; no shadows on content. */
import { Platform, StyleSheet, type ViewStyle } from "react-native";
import { tide } from "./colors";

/** A browser window has more room than a phone. */
const onWeb = (web: number, phone: number) =>
  Platform.OS === "web" ? web : phone;

/** A window narrower than this when the page loads gets a tablet's margins. */
const WIDE_WINDOW = 900;
const isWide = () => window.innerWidth >= WIDE_WINDOW;

export const space = {
  xxs: 2,
  xs: 4,
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  xxl: 24,
} as const;

export const layout = {
  screenMargin: Platform.OS === "web" ? (isWide() ? 56 : 24) : 20,
  cardGap: 12,
  landscapeGap: 14,
  chipGap: 8,
  sectionGapAbove: 26,
  sectionGapBelow: 12,
  rowPadding: 10,
} as const;

export const radii = {
  image: 9,
  imageSmall: 6,
  /** The sharp cover inset in a chapter's blurred thumbnail. */
  inset: 5,
  group: 14,
  /** Buttons, chips and badges are capsules. */
  capsule: 999,
} as const;

export const sizes = {
  posterWidth: onWeb(178, 118),
  continueWidth: onWeb(312, 272),
  upNextWidth: 220,
  unitThumbWidth: onWeb(208, 112),
  smallCoverWidth: 44,
  buttonHeight: 50,
  buttonSmallHeight: 34,
  downloadGlyph: 26,
  /** The smallest touch target (Apple HIG). */
  minTarget: 44,
  progressHeight: 3,
  inlineIcon: 12,
} as const;

/** Image shapes, width over height. */
export const aspect = {
  poster: 2 / 3,
  landscape: 16 / 9,
} as const;

export const hairline = {
  width: StyleSheet.hairlineWidth,
  color: tide.line,
} as const;

/**
 * Content is flat; the only shadow is a poster overlapping a hero. Glass
 * belongs to system chrome.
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
