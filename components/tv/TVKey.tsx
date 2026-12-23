import type { FC } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  type ViewInstance,
} from "react-native";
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
  /** Takes no press for now, but keeps the focus. */
  waiting?: boolean;
  refSetter?: (ref: ViewInstance | null) => void;
  hasTVPreferredFocus?: boolean;
  onPress: () => void;
}> = ({
  label,
  icon,
  size = 84,
  chosen = false,
  disabled = false,
  waiting = false,
  refSetter,
  hasTVPreferredFocus,
  onPress,
}) => {
  const box = scaleSize(size);
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount: 1.1, duration: 120 });
  return (
    <Pressable
      ref={refSetter}
      onPress={() => {
        if (!waiting) onPress();
      }}
      onFocus={handleFocus}
      onBlur={handleBlur}
      // `false` would overwrite the state below.
      disabled={disabled || undefined}
      focusable={!disabled}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole='button'
      accessibilityState={{
        selected: chosen,
        // Android would really disable the view, and the focus would be gone.
        disabled: disabled || (waiting && Platform.OS === "ios"),
      }}
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.key,
          { width: box, height: box },
          animatedStyle,
          chosen && styles.chosen,
          waiting && styles.waiting,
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
  waiting: { opacity: 0.4 },
  focused: { backgroundColor: tide.text },
});
