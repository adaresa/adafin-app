import { StyleSheet, View } from "react-native";
import { type TideColor, tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "./TVText";

export type TVStatusTone = "neutral" | "waiting" | "positive" | "danger";

const COLORS = {
  neutral: "textBody",
  waiting: "waiting",
  positive: "positive",
  danger: "danger",
} as const satisfies Record<TVStatusTone, TideColor>;

/** Where something stands, in a word. Not a button: it never takes the focus. */
export function TVStatusPill({
  tone,
  label,
}: {
  tone: TVStatusTone;
  label: string;
}) {
  const color = COLORS[tone];
  return (
    <View
      style={[styles.pill, { backgroundColor: withAlpha(tide[color], 0.16) }]}
    >
      <TVText
        variant='caption'
        color={color}
        numberOfLines={1}
        style={styles.text}
      >
        {label}
      </TVText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: scaleSize(18),
    paddingVertical: scaleSize(5),
    borderRadius: radii.capsule,
  },
  text: { fontWeight: "600" },
});
