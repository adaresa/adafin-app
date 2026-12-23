import type { FC } from "react";
import { Animated, Pressable, StyleSheet } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

/** One round key of several: a letter or a digit. */
export const TVKey: FC<{
  label: string;
  chosen?: boolean;
  hasTVPreferredFocus?: boolean;
  onPress: () => void;
}> = ({ label, chosen = false, hasTVPreferredFocus, onPress }) => {
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount: 1.1, duration: 120 });
  return (
    <Pressable
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole='button'
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.key,
          animatedStyle,
          chosen && styles.chosen,
          focused && styles.focused,
        ]}
      >
        <TVText variant='label' color={focused ? "bg" : "text"}>
          {label}
        </TVText>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  key: {
    width: scaleSize(84),
    height: scaleSize(84),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.text, 0.1),
  },
  chosen: { backgroundColor: withAlpha(tide.text, 0.3) },
  focused: { backgroundColor: tide.text },
});
