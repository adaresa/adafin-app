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

export const ParallaxPageColors = {
  background: tide.bg,
  clear: withAlpha(tide.bg, 0),
} as const;
