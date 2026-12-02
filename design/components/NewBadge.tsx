import { StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { radii } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { TideText } from "./TideText";

/**
 * The one "N new" capsule (design brief §4.2), for new episodes and new
 * chapters alike. Its text is part of the card's label, so it is hidden from
 * VoiceOver here.
 */
export function NewBadge({ label }: { label: string }) {
  return (
    <View
      style={styles.capsule}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <TideText
        variant='badge'
        color='onAccent'
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        numberOfLines={1}
      >
        {label}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.capsule,
    backgroundColor: tide.accent,
  },
});
