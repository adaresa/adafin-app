import { Pressable, StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { useTideHaptic } from "../haptics";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { TideText } from "./TideText";

export interface SegmentedControlProps<T extends string> {
  segments: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** As wide as its parent, in equal parts. */
  fill?: boolean;
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
  fill,
}: SegmentedControlProps<T>) {
  const tick = useTideHaptic("select");
  return (
    <View
      style={[styles.track, fill && styles.fill]}
      accessibilityRole='radiogroup'
      accessibilityLabel={accessibilityLabel}
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            onPress={() => {
              if (selected) return;
              tick();
              onChange(segment.value);
            }}
            style={[
              styles.segment,
              selected && styles.selected,
              fill && styles.part,
            ]}
            accessibilityRole='radio'
            accessibilityLabel={segment.label}
            accessibilityState={{ checked: selected }}
          >
            <TideText
              variant='secondary'
              color={selected ? "text" : "text2"}
              numberOfLines={1}
              maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
              style={styles.label}
            >
              {segment.label}
            </TideText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    alignSelf: "flex-start",
    gap: 2,
    padding: 3,
    borderRadius: 10,
    backgroundColor: tide.surface2,
    borderWidth: 0.5,
    borderColor: tide.line,
  },
  segment: {
    minHeight: 30,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 7,
  },
  fill: { alignSelf: "stretch" },
  part: { flex: 1, alignItems: "center", minHeight: 38 },
  selected: { backgroundColor: tide.surface3 },
  label: { fontWeight: "600" },
});
