// Values from Tide's tokens (design/colors.ts).
import { tide, withAlpha } from "@/design/colors";

export const Colors = {
  primary: tide.accent,
  text: tide.text,
  background: tide.bg,
  tint: "#fff",
  icon: tide.text2,
  tabIconDefault: tide.text2,
  tabIconSelected: tide.accent,
  live: "#EF4444",
};

/** Android TV's BlurView only tints, so a TV sheet needs its own backing. */
export const TV_PANEL_BACKING = "rgba(18, 18, 20, 0.96)";

export const TV_SKELETON = "#262626";

/** Requested means approved and on its way. */
export const SeerrStatusColors = {
  available: tide.positive,
  pending: tide.waiting,
  requested: tide.accentText,
} as const;

/** Seerr's warning yellow. */
export const SeerrIssueColors = {
  background: "rgba(234, 179, 8, 0.5)",
  border: "#facc15",
  focused: "rgba(234, 179, 8, 0.8)",
} as const;

export const SheetColors = {
  background: tide.sheet,
  group: tide.surface2,
  separator: tide.surface3,
  secondaryText: tide.text2,
  idle: tide.text3,
} as const;

export const ParallaxPageColors = {
  background: tide.bg,
  clear: withAlpha(tide.bg, 0),
} as const;
