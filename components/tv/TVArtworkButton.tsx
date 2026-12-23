import type { FC, ReactNode } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import { tide } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useRememberedFocus } from "./hooks/useRememberedFocus";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";

export interface TVArtworkButtonProps {
  width: number;
  /** Width over height. */
  aspectRatio: number;
  onPress: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
  /** Stays focusable while disabled, for navigation. */
  focusableWhenDisabled?: boolean;
  scaleAmount?: number;
  refSetter?: (ref: ViewInstance | null) => void;
  accessibilityLabel?: string;
  /** Drawn over the artwork while it holds the focus. */
  focusedOverlay?: ReactNode;
  /** The artwork, and what lies on it. */
  children?: ReactNode;
}

/** Artwork the remote can stand on: it grows a little and gets a white edge. */
export const TVArtworkButton: FC<TVArtworkButtonProps> = ({
  width,
  aspectRatio,
  onPress,
  onLongPress,
  onFocus,
  onBlur,
  hasTVPreferredFocus = false,
  disabled = false,
  focusableWhenDisabled = false,
  scaleAmount = 1.05,
  refSetter,
  accessibilityLabel,
  focusedOverlay,
  children,
}) => {
  const { setView, reportFocus } = useRememberedFocus(refSetter, onFocus);
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount, onFocus: reportFocus, onBlur });

  return (
    <Pressable
      ref={setView}
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus && !disabled}
      disabled={disabled && !focusableWhenDisabled}
      focusable={!disabled || focusableWhenDisabled}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={animatedStyle}>
        <View style={[styles.art, { width, aspectRatio }]}>
          {children}
          {focused ? focusedOverlay : null}
          <View
            pointerEvents='none'
            style={[styles.edge, focused && styles.focusedEdge]}
          />
        </View>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  art: {
    borderRadius: radii.image,
    overflow: "hidden",
    backgroundColor: tide.surface,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.image,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tide.imageEdge,
  },
  focusedEdge: { borderWidth: scaleSize(5), borderColor: tide.text },
});
