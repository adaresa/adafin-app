/**
 * Tide's glass: a translucent blurred surface with a hairline highlight, for
 * surfaces that float over content or artwork, never plain rows. How
 * `GlassSurface` draws it: on iOS 26 the system material, on earlier iOS
 * `expo-blur`, on Android 12+ a RenderEffect blur of a `GlassBackdrop`, and
 * the solid `fallback` under Reduce Transparency or otherwise.
 */
import { tide } from "./colors";

export const glass = {
  /** Over the blur: just enough to lift it off the canvas, not a grey fill. */
  tint: "rgba(255, 255, 255, 0.045)",
  border: "rgba(255, 255, 255, 0.14)",
  /** Light from above for a scene with nothing behind it to blur; without it, glass over black reads as flat grey. */
  sheen: [
    "rgba(255, 255, 255, 0.075)",
    "rgba(255, 255, 255, 0.02)",
    "rgba(255, 255, 255, 0)",
  ] as const,
  sheenLocations: [0, 0.45, 1] as const,
  highlight: "rgba(255, 255, 255, 0.22)",
  /** Solid stand-in under Reduce Transparency or without a blur: surface. */
  fallback: tide.surface,
  fallbackBorder: tide.line,
  blur: 40,
  /** Android's RenderEffect blur reads stronger; expo-blur divides by this. */
  androidBlurReduction: 3,
  radius: 20,
  radiusLarge: 24,
} as const;

export type GlassMode = "liquid" | "blur" | "solid";

export const glassMode = ({
  reduceTransparency,
  liquidGlass,
  platform,
  hasBlurTarget,
}: {
  reduceTransparency: boolean;
  liquidGlass: boolean;
  platform: string;
  hasBlurTarget: boolean;
}): GlassMode => {
  if (reduceTransparency) return "solid";
  if (platform === "ios") return liquidGlass ? "liquid" : "blur";
  if (platform === "android") return hasBlurTarget ? "blur" : "solid";
  return "solid";
};
