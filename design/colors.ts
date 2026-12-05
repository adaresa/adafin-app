/**
 * Tide's colours. Dark only, with semantic names. Every text token passes
 * 4.5:1 on bg, surface and surface2 (`colors.test.ts`). Purple means "act"
 * or "progress", never decoration.
 */
import tailwindColors from "./tailwind-colors.json";

export const tide = {
  bg: "#07060A",
  surface: "#161519",
  /** Buttons, fields, the avatar, a selected segment's track: white at 11%. */
  surface2: "#222125",
  surface3: "#2F2E31",
  sheet: "#121115",
  line: "rgba(244, 242, 248, 0.09)",
  outline: "rgba(244, 242, 248, 0.16)",
  /** The inner edge drawn around artwork so dark art keeps its shape. */
  imageEdge: "rgba(255, 255, 255, 0.12)",

  text: "#F4F2F8",
  textBody: "#D7D3DE",
  text2: "#A6A1B0",
  text3: "#8B8693",

  /** Primary button fill, progress, selected tab, badges. White on it 5.4:1. */
  accent: "#9333EA",
  /** Accent text and glyphs on dark; accent itself is too dim for small text. */
  accentText: "#C084FC",
  accentSoft: "rgba(147, 51, 234, 0.16)",
  onAccent: "#FFFFFF",

  positive: "#5BD39A",
  waiting: "#F2B84B",
  danger: "#F27171",

  track: "rgba(255, 255, 255, 0.18)",
  trackOnImage: "rgba(255, 255, 255, 0.28)",
  /** A switch's track when off (iOS's own), visible on glass too. */
  switchOff: "rgba(120, 120, 128, 0.32)",
  glass: "rgba(20, 18, 26, 0.6)",
  reader: "#000000",
} as const;

export type TideColor = keyof typeof tide;

/**
 * The Tailwind scales the app's classes resolve through; `tailwind.config.js`
 * reads the same JSON. Neutral steps are Tide's greys (950 bg, 900 surface,
 * 800 surface2); purple 600 is the accent.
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
