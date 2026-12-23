import type React from "react";
import { useEffect, useRef } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
} from "react-native";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVSheetTiming } from "@/constants/TVSheet";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";

interface TVInputProps extends TextInputProps {
  placeholder: string;
  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
}

export const TVInput: React.FC<TVInputProps> = ({
  placeholder,
  hasTVPreferredFocus = false,
  disabled = false,
  ...props
}) => {
  const typography = useScaledTVTypography();
  const inputRef = useRef<TextInputInstance>(null);
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount: 1.02, duration: 120 });

  // Android's field takes the remote itself; around it, a button would be a second stop.
  const standsOnBox = Platform.OS === "ios" && !disabled;
  const starts = hasTVPreferredFocus && !disabled;

  // Android gives a preferred focus to views only, never to a field.
  useEffect(() => {
    if (!starts || Platform.OS === "ios") return;
    const timer = setTimeout(
      () => inputRef.current?.focus(),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, [starts]);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={standsOnBox && starts}
      disabled={disabled}
      focusable={standsOnBox}
      accessible={standsOnBox}
      accessibilityLabel={placeholder}
    >
      <Animated.View
        style={[styles.field, animatedStyle, focused && styles.focused]}
      >
        <TextInput
          ref={inputRef}
          placeholder={placeholder}
          placeholderTextColor={tide.text2}
          allowFontScaling={false}
          style={[styles.input, { fontSize: typography.body }]}
          onFocus={handleFocus}
          onBlur={handleBlur}
          editable={!disabled}
          {...props}
        />
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  field: {
    borderRadius: scaleSize(22),
    borderWidth: scaleSize(4),
    borderColor: "transparent",
    backgroundColor: withAlpha(tide.text, 0.1),
  },
  focused: { borderColor: tide.text },
  input: {
    // A floor, not a fixed height: Android pads a TextInput inside its height,
    // which cut the top off the larger text sizes.
    minHeight: scaleSize(84),
    paddingHorizontal: scaleSize(28),
    color: tide.text,
  },
});
