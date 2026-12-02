import { useEffect, useRef } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { clampFraction } from "@/adafin/media/cardModel";
import { tide } from "../colors";
import { duration, easing } from "../motion";
import { sizes } from "../space";

export interface ProgressBarProps {
  /** 0–1. */
  fraction: number;
  /** Drawn over artwork: a lighter track. */
  onImage?: boolean;
  /**
   * Set for a bar that stands alone; a bar inside a card is part of the
   * card's own label and stays hidden from VoiceOver.
   */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one progress bar (design brief §4.3): 3 pt, accent on 18% white. It
 * appears at its value and fills from the old value when the value changes;
 * under Reduce Motion it jumps.
 */
export function ProgressBar({
  fraction,
  onImage,
  accessibilityLabel,
  style,
}: ProgressBarProps) {
  const value = clampFraction(fraction);
  const reduceMotion = useReducedMotion();
  const fill = useSharedValue(value);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fill.value = reduceMotion
      ? value
      : withTiming(value, {
          duration: duration.progress,
          easing: easing.standard,
        });
  }, [value, reduceMotion, fill]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.value * 100}%`,
  }));

  const percent = Math.round(value * 100);
  return (
    <View
      style={[
        styles.track,
        { backgroundColor: onImage ? tide.trackOnImage : tide.track },
        style,
      ]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? "yes" : "no"}
      accessibilityRole={accessibilityLabel ? "progressbar" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <Animated.View style={[styles.fill, fillStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: sizes.progressHeight,
    borderRadius: sizes.progressHeight / 2,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: sizes.progressHeight / 2,
    backgroundColor: tide.accent,
  },
});
