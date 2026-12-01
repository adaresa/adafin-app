/**
 * Tide's colours (design brief §5.1), with Direction B's darker blacks for the
 * canvas and surfaces (Kasper, 2026-12-01): bg is B's #07060A and the
 * surfaces are B's white-at-6/11/16% laid on it, as solid colours. Hairlines,
 * text and the purple rules are A's; text3 is lifted so every text token
 * passes 4.5:1 on bg, surface and surface2 (`colors.test.ts`). Dark only in
 * v1; the names are semantic so a light palette can come later.
 *
 * Purple means "act" or "progress": the primary button, progress fills, the
 * selected tab and selection, the "N new" badge. Never decoration.
 */
import tailwindColors from "./tailwind-colors.json";

export const tide = {
  /** The page: B's near-black. */
  bg: "#07060A",
  /** Grouped rows, cards: white at 6% on bg. */
  surface: "#161519",
  /** Buttons, fields, the avatar, a selected segment's track: white at 11%. */
  surface2: "#222125",
  /** A selected segment, one step above surface2: white at 16%. */
  surface3: "#2F2E31",
  /** A sheet's own background, a hair darker than surface. */
  sheet: "#121115",
  /** Hairlines between rows and around cards: text at 9%. */
  line: "rgba(244, 242, 248, 0.09)",
  /** A chip's outline: text at 16%. */
  outline: "rgba(244, 242, 248, 0.16)",
  /** The inner edge drawn around artwork so dark art keeps its shape. */
  imageEdge: "rgba(255, 255, 255, 0.12)",

  /** Primary text, the brand off-white. 18.2:1 on bg. */
  text: "#F4F2F8",
  /** Long-form text (an overview), a step softer than text. */
  textBody: "#D7D3DE",
  /** Secondary text. 8.0:1 on bg, 6.4:1 on surface2. */
  text2: "#A6A1B0",
  /** Tertiary text. 5.7:1 on bg, 4.5:1 on surface2 (A's #77727F fell short). */
  text3: "#8B8693",

  /** Primary button fill, progress, selected tab, badges. White on it 5.4:1. */
  accent: "#9333EA",
  /** Accent text and glyphs on dark; accent itself is too dim for small text. */
  accentText: "#C084FC",
  /** Secondary buttons (Request) and selected chips: accent at 16%. */
  accentSoft: "rgba(147, 51, 234, 0.16)",
  /** Text and glyphs drawn on an accent fill. */
  onAccent: "#FFFFFF",

  /** Request added, success. */
  positive: "#5BD39A",
  /** Waiting for Wi-Fi, pending. */
  waiting: "#F2B84B",
  /** Failed, destructive. */
  danger: "#F27171",

  /** A progress bar's empty track on the page. */
  track: "rgba(255, 255, 255, 0.18)",
  /** A progress bar's empty track drawn over artwork. */
  trackOnImage: "rgba(255, 255, 255, 0.28)",
  /** A switch's track when off (iOS's own), visible on glass too. */
  switchOff: "rgba(120, 120, 128, 0.32)",
  /** A dark scrim under a circle button floating over artwork. */
  glass: "rgba(20, 18, 26, 0.6)",
  /** The reader's background. */
  reader: "#000000",
} as const;

export type TideColor = keyof typeof tide;

/**
 * The Tailwind scales upstream's classes resolve through (`bg-neutral-900`,
 * `text-purple-400`...). `tailwind.config.js` reads the same JSON, so
 * upstream screens follow the tokens without being edited. Neutral steps are
 * Tide's tinted greys: 950 is bg, 900 surface, 800 surface2, 400 text2,
 * 500 text3, 50 text. Purple is Tailwind's own scale, pinned: 600 is the
 * brand accent and 400 accentText already.
 */
export const tailwindPalette = tailwindColors;

/** `color` at `opacity` (0–1), for a hex token. */
export const withAlpha = (color: string, opacity: number): string => {
  const hex = color.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return color;
  const value = Number.parseInt(hex, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};
