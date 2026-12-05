import React from "react";
import {
  Animated,
  Pressable,
  View,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import { SeerrIssueColors } from "@/constants/Colors";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";

export interface TVButtonProps {
  onPress: () => void;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "glass" | "warning";
  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  scaleAmount?: number;
  square?: boolean;
  refSetter?: (ref: ViewInstance | null) => void;
  nextFocusDown?: number;
  nextFocusUp?: number;
}

const getButtonStyles = (
  variant: "primary" | "secondary" | "glass" | "warning",
  focused: boolean,
) => {
  switch (variant) {
    case "warning":
      // Seerr's issue yellow, as the phone's report button.
      return {
        backgroundColor: focused
          ? SeerrIssueColors.focused
          : SeerrIssueColors.background,
        borderWidth: scaleSize(2),
        borderColor: focused
          ? "rgba(255, 255, 255, 0.9)"
          : SeerrIssueColors.border,
      };
    case "glass":
      return {
        // Constant border width, colour swaps only: toggling width relayouts the row on every focus move.
        backgroundColor: focused
          ? "rgba(255, 255, 255, 0.25)"
          : "rgba(255, 255, 255, 0.1)",
        borderWidth: scaleSize(2),
        borderColor: focused
          ? "rgba(255, 255, 255, 0.9)"
          : "rgba(255, 255, 255, 0)",
      };
    case "secondary":
      return {
        backgroundColor: focused
          ? "rgba(255, 255, 255, 0.3)"
          : "rgba(255, 255, 255, 0.15)",
        borderWidth: scaleSize(2),
        borderColor: focused
          ? "rgba(255, 255, 255, 0.9)"
          : "rgba(255, 255, 255, 0)",
      };
    default:
      // The fill must signal focus: a white ring is invisible on it and Android TV doesn't reliably draw
      // the iOS glow, so the resting fill is dimmed and the focused one opaque with a glow.
      return {
        backgroundColor: focused ? "#ffffff" : "rgba(255, 255, 255, 0.7)",
        borderWidth: 0,
        borderColor: "transparent",
      };
  }
};

export const TVButton: React.FC<TVButtonProps> = ({
  onPress,
  children,
  variant = "primary",
  hasTVPreferredFocus = false,
  disabled = false,
  style,
  scaleAmount = 1.04,
  square = false,
  refSetter,
  nextFocusDown,
  nextFocusUp,
}) => {
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount });

  const buttonStyles = getButtonStyles(variant, focused);

  return (
    <Pressable
      ref={refSetter}
      accessibilityRole='button'
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus && !disabled}
      disabled={disabled}
      focusable={!disabled}
      nextFocusDown={nextFocusDown}
      nextFocusUp={nextFocusUp}
    >
      <Animated.View style={[animatedStyle, style]}>
        <View
          style={{
            backgroundColor: buttonStyles.backgroundColor,
            borderWidth: buttonStyles.borderWidth,
            borderColor: buttonStyles.borderColor,
            borderRadius: scaleSize(12),
            paddingVertical: scaleSize(18),
            paddingHorizontal: square ? scaleSize(18) : scaleSize(32),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            minWidth: square ? undefined : scaleSize(180),
            // tvOS-only glow. No elevation: on Android it draws a detached drop shadow outside the button;
            // Android TV's focus signal is the fill/border swap and the scale.
            shadowColor: "#fff",
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: focused ? 0.5 : 0,
            shadowRadius: focused ? scaleSize(15) : 0,
          }}
        >
          {children}
        </View>
      </Animated.View>
    </Pressable>
  );
};
