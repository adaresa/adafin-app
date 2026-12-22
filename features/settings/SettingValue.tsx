import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";

/** What a setting is now, as the trigger of the menu that changes it. */
export function SettingValue({
  label,
  accent = false,
}: {
  label: string;
  /** Something is on that will end by itself (paused notifications). */
  accent?: boolean;
}) {
  return (
    <View style={styles.trigger}>
      <TideText color={accent ? "accentText" : "text2"} style={styles.label}>
        {label}
      </TideText>
      <TideIcon name='chevronUpDown' size={13} color={tide.text3} />
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
    // With the row's own padding, a full touch target.
    minHeight: sizes.minTarget - 14,
    paddingLeft: 12,
  },
  label: { flexShrink: 1, fontSize: 15, lineHeight: 20, textAlign: "right" },
});
