import { BlurView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import type { ViewProps } from "react-native";

// isGlassEffectAPIAvailable guards iOS 26 betas that ship without the API.
const useLiquidGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Liquid Glass on iOS 26+, BlurView below that (GlassView is a plain View there). */
export const GlassSurface: React.FC<ViewProps> = ({
  children,
  style,
  ...props
}) => {
  if (useLiquidGlass) {
    return (
      <GlassView style={style} {...props}>
        {children}
      </GlassView>
    );
  }

  return (
    <BlurView
      intensity={50}
      tint='default'
      style={[{ overflow: "hidden" }, style]}
      {...props}
    >
      {children}
    </BlurView>
  );
};
