import type { FC } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  type ViewInstance,
} from "react-native";
import { type TideColor, tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useRememberedFocus } from "./hooks/useRememberedFocus";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

export interface TVPillProps {
  icon?: TideIconName;
  label: string;
  /** Spoken instead of the label, where the label does not say what OK does. */
  accessibilityLabel?: string;
  onPress: () => void;
  /**
   * `primary` is the page's one accent button; `chosen` is the one in use of
   * several; `bare` has no fill until it is focused: for buttons over a picture.
   */
  look?: "filled" | "primary" | "chosen" | "bare";
  focusable?: boolean;
  /** Grey, and passed over by the remote. */
  disabled?: boolean;
  /** What it does is under way. It keeps the focus, and takes no press. */
  busy?: boolean;
  hasTVPreferredFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  refSetter?: (ref: ViewInstance | null) => void;
}

const RESTING = {
  filled: { fill: withAlpha(tide.text, 0.14), color: "text" },
  primary: { fill: tide.accent, color: "onAccent" },
  chosen: { fill: withAlpha(tide.text, 0.3), color: "text" },
  bare: { fill: withAlpha(tide.text, 0), color: "text" },
} as const satisfies Record<
  NonNullable<TVPillProps["look"]>,
  { fill: string; color: TideColor }
>;

/** Its words stay readable: they often say what is missing. */
const DISABLED_FILL = withAlpha(tide.text, 0.08);

/** The TV's named button: a capsule that turns white under the focus. */
export const TVPill: FC<TVPillProps> = ({
  icon,
  label,
  accessibilityLabel = label,
  onPress,
  look = "filled",
  disabled = false,
  busy = false,
  focusable = !disabled,
  hasTVPreferredFocus = false,
  onFocus,
  onBlur,
  refSetter,
}) => {
  const { setView, reportFocus } = useRememberedFocus(refSetter, onFocus);
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({
      scaleAmount: 1.05,
      duration: 120,
      onFocus: reportFocus,
      onBlur,
    });
  const resting = RESTING[look];
  const color = focused ? "bg" : disabled ? "text2" : resting.color;
  return (
    <Pressable
      ref={setView}
      onPress={() => {
        if (!busy) onPress();
      }}
      disabled={disabled}
      onFocus={handleFocus}
      onBlur={handleBlur}
      focusable={focusable}
      hasTVPreferredFocus={hasTVPreferredFocus && focusable}
      accessibilityRole='button'
      accessibilityState={{ busy }}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View
        style={[
          styles.pill,
          animatedStyle,
          {
            backgroundColor: focused
              ? tide.text
              : disabled
                ? DISABLED_FILL
                : resting.fill,
          },
        ]}
      >
        {busy ? (
          <ActivityIndicator size='small' color={tide[color]} />
        ) : icon ? (
          <TideIcon name={icon} size={scaleSize(34)} color={tide[color]} />
        ) : null}
        <TVText variant='label' color={color} numberOfLines={1}>
          {label}
        </TVText>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(14),
    minHeight: scaleSize(72),
    paddingHorizontal: scaleSize(32),
    borderRadius: radii.capsule,
  },
});
