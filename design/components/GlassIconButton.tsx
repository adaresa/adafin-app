import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { tide } from "../colors";
import { PRESS_SCALE_SMALL, spring } from "../motion";
import { radii, sizes } from "../space";
import { useReduceMotion } from "../useReduceMotion";
import { GlassPanel } from "./GlassPanel";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";

export interface GlassIconButtonProps {
  icon: TideIconName;
  accessibilityLabel: string;
  onPress?: () => void;
  /** The drawn circle; 44 by default, never smaller than the touch target. */
  size?: number;
  /** A new icon pops in after a tap, for a button whose icon says a state it changes (add, then a check). */
  pop?: boolean;
}

/** Where a popping icon starts, as a share of its size. */
const POP_FROM = 0.4;
/** How long after a tap a new icon still counts as the tap's: the change can wait on the app's state. */
const POP_AFTER_TAP_MS = 1500;

export function GlassIconButton({
  icon,
  accessibilityLabel,
  onPress,
  size = sizes.minTarget,
  pop = false,
}: GlassIconButtonProps) {
  const side = Math.max(size, sizes.minTarget);
  const reduceMotion = useReduceMotion();
  const glyph = useSharedValue(1);
  const shown = useRef(icon);
  // Only a tap's change pops: one that comes by itself (a refetch) doesn't.
  const tappedAt = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (shown.current === icon) return;
    shown.current = icon;
    const tapped = Date.now() - tappedAt.current < POP_AFTER_TAP_MS;
    tappedAt.current = Number.NEGATIVE_INFINITY;
    if (!pop || !tapped || reduceMotion) return;
    glyph.value = POP_FROM;
    glyph.value = withSpring(1, spring.pop);
  }, [icon, pop, reduceMotion, glyph]);
  const glyphStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, glyph.value * 1.6),
    transform: [{ scale: glyph.value }],
  }));
  return (
    <PressableScale
      onPress={
        onPress &&
        (() => {
          tappedAt.current = Date.now();
          onPress();
        })
      }
      disabled={!onPress}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      scale={PRESS_SCALE_SMALL}
      style={{ width: side, height: side }}
    >
      <GlassPanel radius={radii.capsule} style={StyleSheet.absoluteFill}>
        <Animated.View style={[styles.center, glyphStyle]}>
          <TideIcon
            name={icon}
            size={Math.round(side * 0.45)}
            color={tide.text}
          />
        </Animated.View>
      </GlassPanel>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
