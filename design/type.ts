/**
 * Tide's type: New York for large titles and headers, SF for everything
 * functional, SF Mono only for eyebrows. On iOS React Native maps "ui-serif"
 * to New York and "ui-monospace" to SF Mono (RCTFontUtils.mm). Android has no
 * New York, and its "serif" alias is the vendor's to change (OxygenOS draws
 * sans), so it gets Source Serif 4 Subhead SemiBold, bundled by expo-font's
 * plugin as the family "SourceSerif4" (app.json). Sizes scale with Dynamic
 * Type; a style that must not grow sets `maxFontSizeMultiplier` where it is
 * drawn.
 */
import { Platform, type TextStyle } from "react-native";

export const fontFamily = {
  // The bundled face has one weight, 600, the one every serif style uses.
  serif: Platform.select({ ios: "ui-serif", default: "SourceSerif4" }),
  mono: Platform.select({ ios: "ui-monospace", default: "monospace" }),
  sans: undefined,
} as const;

/** Numbers that line up and don't jitter as they change. */
export const tabularNums: TextStyle = { fontVariant: ["tabular-nums"] };

const tracking = (size: number, em: number) =>
  Math.round(size * em * 100) / 100;

// Android cuts a last line's glyphs at its line height, and Source Serif's
// "y" and "g" need this much of it: tighter, and they lose their tails.
const ANDROID_SERIF_LINE = 1.21;

// Titles grow with the window's room in a browser.
const SERIF_SCALE = Platform.OS === "web" ? 1.2 : 1;

const serif = (size: number, line: number, em: number): TextStyle =>
  serifStyle(size * SERIF_SCALE, line * SERIF_SCALE, em);

const serifStyle = (
  fontSize: number,
  lineHeight: number,
  em: number,
): TextStyle => ({
  fontFamily: fontFamily.serif,
  fontSize,
  lineHeight:
    Platform.OS === "android"
      ? Math.max(lineHeight, Math.ceil(fontSize * ANDROID_SERIF_LINE))
      : lineHeight,
  fontWeight: "600",
  letterSpacing: tracking(fontSize, em),
});

/** The type scale. Colours are separate (`tide.text`, `text2`...). */
export const type = {
  /** A tab root's title: "Home", "Read". */
  largeTitle: serif(34, 38, -0.015),
  /** A detail page's or a request sheet's title. */
  detailTitle: serif(28, 30, -0.015),
  /** A section's header: "Continue", "New for you". */
  sectionTitle: serif(21, 25, -0.01),
  barTitle: serif(17, 20, 0),

  cardTitle: { fontSize: 14, lineHeight: 17.5, fontWeight: "500" },
  rowTitle: { fontSize: 15, lineHeight: 19, fontWeight: "500" },
  body: { fontSize: 17, lineHeight: 22, fontWeight: "400" },
  bodySmall: { fontSize: 15, lineHeight: 21.75, fontWeight: "400" },
  secondary: { fontSize: 13, lineHeight: 17, fontWeight: "400" },
  caption: { fontSize: 12.5, lineHeight: 16, fontWeight: "400" },
  /** Kind and "Not in your library": SF Mono, uppercase, +6%. */
  eyebrow: {
    fontFamily: fontFamily.mono,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "500",
    letterSpacing: tracking(11, 0.06),
    textTransform: "uppercase",
  },
  button: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  buttonSmall: { fontSize: 14, lineHeight: 18, fontWeight: "500" },
  /** The "N new" capsule. */
  badge: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "600",
    letterSpacing: tracking(11, 0.01),
  },
} satisfies Record<string, TextStyle>;

export type TypeStyle = keyof typeof type;

/** Max Dynamic Type multiplier for text in a fixed shape (badge, chip, button label); past it the shape clips. */
export const FIXED_SHAPE_MAX_FONT_SCALE = 1.4;
