import {
  ActivityIndicator,
  type GestureResponderEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { tide } from "../colors";
import { radii, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";
import { TideText } from "./TideText";

/**
 * `primary` is a page's one action; `secondary` is 34 pt on surface2; `soft`
 * is an action that adds; `quiet` is the primary's shape for a done state.
 */
export type ButtonVariant = "primary" | "secondary" | "soft" | "quiet";

export interface ButtonProps {
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  icon?: TideIconName;
  disabled?: boolean;
  /** Working on the press: a spinner over the label, which keeps the button's width. */
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const LOOK: Record<
  ButtonVariant,
  {
    fill: string;
    text: "onAccent" | "text" | "text2" | "accentText";
    large: boolean;
  }
> = {
  primary: { fill: tide.accent, text: "onAccent", large: true },
  quiet: { fill: tide.surface2, text: "text", large: true },
  secondary: { fill: tide.surface2, text: "text", large: false },
  soft: { fill: tide.accentSoft, text: "accentText", large: false },
};

const DISABLED = { fill: tide.surface2, text: "text2" } as const;

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled,
  loading,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: ButtonProps) {
  // Its own look, not a dimmed fill: a dark label sinks into a dimmed accent,
  // and the label often says what is still missing.
  const look = disabled ? { ...LOOK[variant], ...DISABLED } : LOOK[variant];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading || !onPress}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: Boolean(disabled || loading),
        busy: Boolean(loading),
      }}
      testID={testID}
      style={[
        look.large ? styles.large : styles.small,
        { backgroundColor: look.fill },
        style,
      ]}
    >
      <View style={[styles.content, loading && styles.hidden]}>
        {icon ? (
          <TideIcon
            name={icon}
            size={look.large ? 18 : 15}
            color={tide[look.text]}
            scaleWithText={FIXED_SHAPE_MAX_FONT_SCALE}
          />
        ) : null}
        <TideText
          variant={look.large ? "button" : "buttonSmall"}
          color={look.text}
          numberOfLines={1}
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        >
          {label}
        </TideText>
      </View>
      {loading ? (
        <ActivityIndicator color={tide[look.text]} style={styles.spinner} />
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  large: {
    minHeight: sizes.buttonHeight,
    borderRadius: radii.capsule,
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  small: {
    minHeight: sizes.buttonSmallHeight,
    borderRadius: radii.capsule,
    paddingHorizontal: 14,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  hidden: { opacity: 0 },
  spinner: { ...StyleSheet.absoluteFill },
});
