import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { tide, withAlpha } from "../colors";
import { duration, easing } from "../motion";
import { radii, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "../type";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";

/** The selected fill and the resting outline, each faded to nothing, so a change fades in one hue. */
const NO_FILL = withAlpha(tide.accent, 0);
const NO_OUTLINE = "rgba(244, 242, 248, 0)";

export interface ChipProps {
  label: string;
  icon?: TideIconName;
  selected?: boolean;
  onPress?: () => void;
  /** What a tap does, when the label alone does not say ("Sort order"). */
  accessibilityHint?: string;
}

export function Chip({
  label,
  icon,
  selected,
  onPress,
  accessibilityHint,
}: ChipProps) {
  // A change of selection fades the fill, outline and text in step; a colour
  // fade moves nothing, so it stays under Reduce Motion.
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(selected ? 1 : 0, {
      duration: duration.fast,
      easing: easing.standard,
    });
  }, [selected, on]);

  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      on.value,
      [0, 1],
      [NO_FILL, tide.accentSoft],
    ),
    borderColor: interpolateColor(on.value, [0, 1], [tide.outline, NO_OUTLINE]),
  }));
  const ink = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [tide.text, tide.accentText]),
  }));

  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: Boolean(selected) }}
      style={[styles.chip, fill]}
    >
      {icon ? (
        <TideIcon
          name={icon}
          size={16}
          color={selected ? tide.accentText : tide.text2}
          scaleWithText={FIXED_SHAPE_MAX_FONT_SCALE}
        />
      ) : null}
      <Animated.Text
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        style={[type.buttonSmall, ink]}
      >
        {label}
      </Animated.Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: sizes.buttonSmallHeight,
    paddingHorizontal: 13,
    borderRadius: radii.capsule,
    borderWidth: 0.5,
  },
});
