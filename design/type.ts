/**
 * Tide's type (design brief §5.2): New York for large titles, section headers
 * and detail titles; SF for everything functional; SF Mono only for eyebrows.
 *
 * No font file ships. On iOS, React Native's text renderer maps the CSS
 * generic families to the system designs: "ui-serif" is New York and
 * "ui-monospace" SF Mono (RCTFontUtils.mm, `RCTGetFontDescriptorSystemDesign`),
 * so this works in the current build without a native change. Android has
 * no New York: "serif" is Noto Serif and "monospace" Droid Sans Mono.
 *
 * Sizes are the brief's points at the default text size. Text built from
 * these scales with Dynamic Type (allowFontScaling stays on); a style that
 * must not grow past a point says so with `maxFontSizeMultiplier` where it
 * is drawn.
 */
import { Platform, type TextStyle } from "react-native";

export const fontFamily = {
  /** New York on iOS, Noto Serif on Android. */
  serif: Platform.select({ ios: "ui-serif", default: "serif" }),
  /** SF Mono on iOS, the system monospace on Android. */
  mono: Platform.select({ ios: "ui-monospace", default: "monospace" }),
  /** The system face (SF Pro / Roboto): leaving fontFamily unset. */
  sans: undefined,
} as const;

/** Numbers that line up and don't jitter as they change. */
export const tabularNums: TextStyle = { fontVariant: ["tabular-nums"] };

/** A size's tracking in points from the brief's em value. */
const tracking = (size: number, em: number) =>
  Math.round(size * em * 100) / 100;

const serif = (
  fontSize: number,
  lineHeight: number,
  em: number,
): TextStyle => ({
  fontFamily: fontFamily.serif,
  fontSize,
  lineHeight,
  fontWeight: "600",
  letterSpacing: tracking(fontSize, em),
});

/**
 * The type scale. Colours are separate (`tide.text`, `text2`...), so a style
 * can be drawn on the page or on an accent fill.
 */
export const type = {
  /** A tab root's title: "Home", "Read". */
  largeTitle: serif(34, 38, -0.015),
  /** A detail page's or a request sheet's title. */
  detailTitle: serif(28, 30, -0.015),
  /** A section's header: "Continue", "New for you". */
  sectionTitle: serif(21, 25, -0.01),
  /** A bar's title: the reader's "Chapter 52". */
  barTitle: serif(17, 20, 0),

  /** A poster's title under the image. */
  cardTitle: { fontSize: 14, lineHeight: 17.5, fontWeight: "500" },
  /** A row's title, a continue card's title. */
  rowTitle: { fontSize: 15, lineHeight: 19, fontWeight: "500" },
  /** iOS Body. */
  body: { fontSize: 17, lineHeight: 22, fontWeight: "400" },
  /** An overview paragraph. */
  bodySmall: { fontSize: 15, lineHeight: 21.75, fontWeight: "400" },
  /** A row's second line, a section's "See all". */
  secondary: { fontSize: 13, lineHeight: 17, fontWeight: "400" },
  /** A card's second line. */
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
  /** The primary button. */
  button: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  /** Secondary buttons and chips. */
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

/**
 * The largest Dynamic Type multiplier for text inside a fixed shape (a
 * badge, a chip, a button's label): past it the shape would clip. Running
 * text has no cap.
 */
export const FIXED_SHAPE_MAX_FONT_SCALE = 1.4;
