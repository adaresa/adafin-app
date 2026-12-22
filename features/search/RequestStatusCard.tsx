import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";

/** Where a request stands and what happens next, in a request sheet with nothing left to press. */
export function RequestStatusCard({
  color,
  text,
}: {
  color: string;
  text: string;
}) {
  return (
    <View style={styles.card}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <TideText variant='bodySmall' style={styles.text}>
        {text}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1 },
});
