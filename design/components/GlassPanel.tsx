import { BlurView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { glass, glassMode } from "../glass";
import { useReduceTransparency } from "../useReduceTransparency";
import { useGlassSheen, useGlassTarget } from "./GlassScene";

// System constants: resolve once. isGlassEffectAPIAvailable guards iOS 26
// betas that shipped without the API (as upstream's GlassSurface does).
const LIQUID_GLASS =
  Platform.OS === "ios" &&
  isLiquidGlassAvailable() &&
  isGlassEffectAPIAvailable();

export interface GlassPanelProps {
  children?: ReactNode;
  /** Corner radius; 20 by default, use 999 for a circle or capsule. */
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Tide's glass surface: Liquid Glass on iOS 26, a dark ultra-thin blur on
 * earlier iOS and on Android over a `GlassScene`, and the solid surface
 * under Reduce Transparency or with nothing to blur. Every mode draws the
 * same hairline with a brighter top edge, so the shape reads the same.
 */
export function GlassPanel({
  children,
  radius = glass.radius,
  style,
}: GlassPanelProps) {
  const reduceTransparency = useReduceTransparency();
  const target = useGlassTarget();
  const sheen = useGlassSheen();
  const mode = glassMode({
    reduceTransparency,
    liquidGlass: LIQUID_GLASS,
    platform: Platform.OS,
    hasBlurTarget: Boolean(target),
  });
  const shape = { borderRadius: radius };
  // Solid (Reduce Transparency) stays a flat surface: no light on it.
  const light =
    sheen && mode !== "solid" ? (
      <LinearGradient
        pointerEvents='none'
        colors={glass.sheen}
        locations={glass.sheenLocations}
        style={[StyleSheet.absoluteFill, shape]}
      />
    ) : null;
  const edge = (
    <View
      pointerEvents='none'
      style={[
        StyleSheet.absoluteFill,
        shape,
        styles.edge,
        mode === "solid" && styles.solidEdge,
      ]}
    />
  );

  if (mode === "liquid") {
    return (
      <GlassView
        glassEffectStyle='regular'
        colorScheme='dark'
        style={[styles.clip, shape, style]}
      >
        {light}
        {children}
        {edge}
      </GlassView>
    );
  }

  return (
    <View style={[styles.clip, shape, mode === "solid" && styles.solid, style]}>
      {mode === "blur" ? (
        <>
          <BlurView
            intensity={glass.blur}
            tint={
              Platform.OS === "ios" ? "systemUltraThinMaterialDark" : "dark"
            }
            blurMethod='dimezisBlurViewSdk31Plus'
            blurTarget={target ?? undefined}
            blurReductionFactor={glass.androidBlurReduction}
            style={[StyleSheet.absoluteFill, shape]}
          />
          <View
            pointerEvents='none'
            style={[StyleSheet.absoluteFill, shape, styles.tint]}
          />
        </>
      ) : null}
      {light}
      {children}
      {edge}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  solid: { backgroundColor: glass.fallback },
  tint: { backgroundColor: glass.tint },
  edge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.border,
    borderTopColor: glass.highlight,
  },
  solidEdge: {
    borderColor: glass.fallbackBorder,
    borderTopColor: glass.fallbackBorder,
  },
});
