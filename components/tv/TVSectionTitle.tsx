import { StyleSheet } from "react-native";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "./TVText";

/** A section's name on a page. Its row starts under the first letter. */
export function TVSectionTitle({ children }: { children: string }) {
  return (
    <TVText variant='heading' numberOfLines={1} style={styles.title}>
      {children}
    </TVText>
  );
}

const styles = StyleSheet.create({ title: { marginBottom: scaleSize(8) } });
