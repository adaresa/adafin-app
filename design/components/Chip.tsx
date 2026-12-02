import { StyleSheet } from "react-native";
import { tide } from "../colors";
import { radii, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";
import { TideText } from "./TideText";

export interface ChipProps {
  label: string;
  icon?: TideIconName;
  /** A filter that is on. */
  selected?: boolean;
  onPress?: () => void;
  /** What a tap does, when the label alone does not say ("Sort order"). */
  accessibilityHint?: string;
}

/**
 * A chip (design brief §2.1, mockup `.pill`): a 34 pt capsule with a
 * hairline outline, for Watch's and Read's shortcuts and filters. Selected,
 * it fills with accentSoft and its text turns accent.
 */
export function Chip({
  label,
  icon,
  selected,
  onPress,
  accessibilityHint,
}: ChipProps) {
  const color = selected ? tide.accentText : tide.text;
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: Boolean(selected) }}
      style={[styles.chip, selected && styles.selected]}
    >
      {icon ? (
        <TideIcon
          name={icon}
          size={16}
          color={selected ? tide.accentText : tide.text2}
          scaleWithText={FIXED_SHAPE_MAX_FONT_SCALE}
        />
      ) : null}
      <TideText
        variant='buttonSmall'
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        style={{ color }}
      >
        {label}
      </TideText>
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
    borderColor: tide.outline,
  },
  selected: {
    backgroundColor: tide.accentSoft,
    borderColor: "transparent",
  },
});
