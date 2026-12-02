/**
 * Tide's glass (Direction B's Downloads, as Liquid Glass rather than B's flat
 * light grey): a translucent blurred surface over the dark canvas, with a
 * hairline highlight and no grey fill. Glass is for surfaces that float over
 * content or artwork (Downloads cards, the hero's round buttons), never for
 * plain rows on the page.
 *
 * How it is drawn, by what the device has (`GlassSurface`):
 * - iOS 26 with Liquid Glass: the system material (`expo-glass-effect`).
 * - Earlier iOS: UIKit's ultra-thin dark material (`expo-blur`).
 * - Android 12+: a RenderEffect blur of a `GlassBackdrop` behind it
 *   (`expo-blur`'s `BlurTargetView`); without a backdrop, the fallback.
 * - Reduce Transparency, and anything else: the solid `fallback`.
 */
import { tide } from "./colors";

export const glass = {
  /** Over the blur: just enough to lift it off the canvas, not a grey fill. */
  tint: "rgba(255, 255, 255, 0.045)",
  /** The hairline around the surface. */
  border: "rgba(255, 255, 255, 0.14)",
  /**
   * Light falling on glass from above, for a scene with nothing behind it to
   * blur (Downloads on the plain canvas): brightest at the top edge, gone by
   * the middle. Without it, glass over black reads as flat grey.
   */
  sheen: [
    "rgba(255, 255, 255, 0.075)",
    "rgba(255, 255, 255, 0.02)",
    "rgba(255, 255, 255, 0)",
  ] as const,
  sheenLocations: [0, 0.45, 1] as const,
  /** The brighter top edge light catches. */
  highlight: "rgba(255, 255, 255, 0.22)",
  /** Solid stand-in under Reduce Transparency or without a blur: surface. */
  fallback: tide.surface,
  /** The fallback's hairline. */
  fallbackBorder: tide.line,
  /** Blur strength (expo-blur intensity, 1–100). */
  blur: 40,
  /** Android's RenderEffect blur reads stronger; expo-blur divides by this. */
  androidBlurReduction: 3,
  /** A glass card's corners (B's queue rows and storage card). */
  radius: 20,
  radiusLarge: 24,
} as const;

/** How a glass surface is drawn, by what the device has (above). */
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
