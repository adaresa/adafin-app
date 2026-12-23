import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import {
  GestureDetector,
  type GestureType,
} from "react-native-gesture-handler";
import Animated, {
  type AnimatedStyle,
  FadeInDown,
  LinearTransition,
} from "react-native-reanimated";
import { MINI_PLAYER_GAP, MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { tide } from "@/design/colors";
import { GlassPanel } from "@/design/components/GlassPanel";
import { duration } from "@/design/motion";
import { radii } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { FLOATING_BAR_MARGIN } from "./floatingTabBarLayout";
import { useTabBarTop } from "./TabBarTop";

export const MINI_BAR_PADDING = 8;
/** Round the picture's own corner, an even step out. */
const RADIUS = radii.image + MINI_BAR_PADDING;

interface MiniBarProps {
  /** Bars already under this one. */
  above?: number;
  /** How far along it is, 0 to 1. */
  fraction: number;
  gesture?: GestureType;
  /** The gesture's own movement. */
  moveStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  pressStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  children: ReactNode;
}

/** A glass bar over the tab bar for something that plays, its progress along the bottom. */
export function MiniBar({
  above = 0,
  fraction,
  gesture,
  moveStyle,
  pressStyle,
  children,
}: MiniBarProps) {
  const tabBarTop = useTabBarTop();
  const reduceMotion = useReduceMotion();
  const bottom =
    tabBarTop +
    MINI_PLAYER_GAP +
    above * (MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP);
  const bar = (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(duration.base)}
      // Down to the tabs when the bar under it goes, and back up.
      layout={
        reduceMotion ? undefined : LinearTransition.duration(duration.base)
      }
      style={[styles.place, { bottom }]}
    >
      <Animated.View style={moveStyle}>
        <Animated.View style={[styles.shadow, pressStyle]}>
          <GlassPanel radius={RADIUS} style={styles.panel}>
            <View style={styles.row}>{children}</View>
            <View style={styles.track} pointerEvents='none'>
              <View
                style={[
                  styles.fill,
                  { width: `${Math.min(1, Math.max(0, fraction)) * 100}%` },
                ]}
              />
            </View>
          </GlassPanel>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
  return gesture ? (
    <GestureDetector gesture={gesture}>{bar}</GestureDetector>
  ) : (
    bar
  );
}

const styles = StyleSheet.create({
  place: {
    position: "absolute",
    left: FLOATING_BAR_MARGIN,
    right: FLOATING_BAR_MARGIN,
    // On a tablet it stays the size of something to tap.
    maxWidth: 560,
    marginHorizontal: "auto",
  },
  shadow: {
    borderRadius: RADIUS,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  panel: { height: MINI_PLAYER_HEIGHT },
  row: { flex: 1, flexDirection: "row", alignItems: "center", paddingRight: 4 },
  track: {
    position: "absolute",
    left: RADIUS,
    right: RADIUS,
    bottom: 0,
    height: 2,
    overflow: "hidden",
    borderRadius: 1,
    backgroundColor: tide.track,
  },
  fill: { height: "100%", backgroundColor: tide.accent },
});
