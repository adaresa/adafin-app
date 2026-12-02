import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { tide } from "../colors";
import { radii, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";
import { TideText } from "./TideText";

/**
 * - `primary`: the one action of a page, 50 pt, accent fill (Resume, Play,
 *   Request).
 * - `secondary`: 34 pt on surface2 (Edit, Pause all).
 * - `soft`: 34 pt on accentSoft with accent text, an action that adds
 *   (Request in a list).
 * - `quiet`: the primary's shape on surface2, for a done state
 *   (Requested).
 */
export type ButtonVariant = "primary" | "secondary" | "soft" | "quiet";

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: TideIconName;
  disabled?: boolean;
  /** Read instead of the label when it needs more words. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

const LOOK: Record<
  ButtonVariant,
  { fill: string; text: "onAccent" | "text" | "accentText"; large: boolean }
> = {
  primary: { fill: tide.accent, text: "onAccent", large: true },
  quiet: { fill: tide.surface2, text: "text", large: true },
  secondary: { fill: tide.surface2, text: "text", large: false },
  soft: { fill: tide.accentSoft, text: "accentText", large: false },
};

/** Tide's buttons (design brief §5.3; mockup `.btn`, `.btn2`): capsules. */
export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled,
  accessibilityLabel,
  accessibilityHint,
  style,
}: ButtonProps) {
  const look = LOOK[variant];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[
        look.large ? styles.large : styles.small,
        { backgroundColor: look.fill },
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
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
  disabled: { opacity: 0.4 },
});
