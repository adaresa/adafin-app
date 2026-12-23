import type { FC } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  type ViewInstance,
} from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useRememberedFocus } from "./hooks/useRememberedFocus";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

export interface TVPillProps {
  icon?: TideIconName;
  label: string;
  onPress: () => void;
  /** `bare` has no fill until it is focused: for buttons over a picture. */
  look?: "filled" | "bare";
  focusable?: boolean;
  hasTVPreferredFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  refSetter?: (ref: ViewInstance | null) => void;
}

/** The TV's named button: a capsule that turns white under the focus. */
export const TVPill: FC<TVPillProps> = ({
  icon,
  label,
  onPress,
  look = "filled",
  focusable = true,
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
  const resting =
    look === "filled" ? withAlpha(tide.text, 0.14) : withAlpha(tide.text, 0);
  return (
    <Pressable
      ref={setView}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      focusable={focusable}
      hasTVPreferredFocus={hasTVPreferredFocus && focusable}
      accessibilityRole='button'
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.pill,
          animatedStyle,
          { backgroundColor: focused ? tide.text : resting },
        ]}
      >
        {icon ? (
          <TideIcon
            name={icon}
            size={scaleSize(34)}
            color={focused ? tide.bg : tide.text}
          />
        ) : null}
        <TVText
          variant='label'
          color={focused ? "bg" : "text"}
          numberOfLines={1}
        >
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
