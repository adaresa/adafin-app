import type { ReactElement } from "react";
import { StyleSheet } from "react-native";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { USES_SYSTEM_SEARCH_FIELD } from "./systemSearchField";

/**
 * Keeps iOS 26 from blurring the top of the scroll view inside, where the page
 * draws its title under the transparent bar. The screen's `scrollEdgeEffects`
 * asks for the same but does not reach Search's scroll view.
 */
export function SharpTop({ children }: { children: ReactElement }) {
  if (!USES_SYSTEM_SEARCH_FIELD) return children;
  return (
    <ScrollViewMarker style={styles.fill} scrollEdgeEffects={{ top: "hidden" }}>
      {children}
    </ScrollViewMarker>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
