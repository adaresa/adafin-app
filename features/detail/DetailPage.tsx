import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";

/**
 * A page whose picture runs under the status bar and the header: its scroll
 * view (`contentInsetAdjustmentBehavior='never'`) and its sheets.
 *
 * The empty view must stay first. On iOS, native tabs look down the first
 * child of every view for a scroll view, and turn its `never` back into an
 * inset under the header: the page then starts with a black band.
 */
export function DetailPage({ children }: { children: ReactNode }) {
  return (
    <View style={styles.page}>
      <View collapsable={false} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
