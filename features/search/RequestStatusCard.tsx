import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { ProgressBar } from "@/design/components/ProgressBar";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";

/** Where a request stands and what happens next, in a request sheet with nothing left to press. */
export function RequestStatusCard({
  color,
  text,
  progress,
}: {
  color: string;
  text: string;
  /** How much of it has downloaded, from 0 to 1. */
  progress?: number;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.line}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <TideText variant='bodySmall' tabular style={styles.text}>
          {text}
        </TideText>
      </View>
      {progress === undefined ? null : <ProgressBar fraction={progress} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 14,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1 },
});
