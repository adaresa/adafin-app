import type { FC } from "react";
import { Animated, Pressable, StyleSheet } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

/** One round key of several: a letter, a digit, or one step more or less. */
export const TVKey: FC<{
  /** What it says, or what is said of its icon. */
  label: string;
  icon?: TideIconName;
  /** At 1080p. */
  size?: number;
  chosen?: boolean;
  disabled?: boolean;
  hasTVPreferredFocus?: boolean;
  onPress: () => void;
}> = ({
  label,
  icon,
  size = 84,
  chosen = false,
  disabled = false,
  hasTVPreferredFocus,
  onPress,
}) => {
  const box = scaleSize(size);
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount: 1.1, duration: 120 });
  return (
    <Pressable
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      disabled={disabled}
      focusable={!disabled}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole='button'
      accessibilityState={{ selected: chosen, disabled }}
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.key,
          { width: box, height: box },
          animatedStyle,
          chosen && styles.chosen,
          focused && styles.focused,
        ]}
      >
        {icon ? (
          <TideIcon
            name={icon}
            size={box * 0.5}
            color={focused ? tide.bg : tide.text}
          />
        ) : (
          <TVText variant='label' color={focused ? "bg" : "text"}>
            {label}
          </TVText>
        )}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  key: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.text, 0.1),
  },
  chosen: { backgroundColor: withAlpha(tide.text, 0.3) },
  focused: { backgroundColor: tide.text },
});
