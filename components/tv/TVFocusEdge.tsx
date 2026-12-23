import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";

const RING = scaleSize(5);
const GAP = scaleSize(4);

/**
 * The edge of a picture the remote can stand on. Under the focus it is a white
 * ring with a dark line inside it, so that it shows on a white poster too. Both
 * lie on the picture: they take no room from the neighbours.
 */
export const TVFocusEdge: FC<{ focused: boolean; radius: number }> = ({
  focused,
  radius,
}) =>
  focused ? (
    <>
      <View
        pointerEvents='none'
        style={[
          styles.edge,
          styles.gap,
          { borderRadius: Math.max(0, radius - RING) },
        ]}
      />
      <View
        pointerEvents='none'
        style={[styles.edge, styles.ring, { borderRadius: radius }]}
      />
    </>
  ) : (
    <View
      pointerEvents='none'
      style={[styles.edge, styles.resting, { borderRadius: radius }]}
    />
  );

const styles = StyleSheet.create({
  edge: StyleSheet.absoluteFill,
  resting: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tide.imageEdge,
  },
  ring: { borderWidth: RING, borderColor: tide.text },
  // Starts a hair under the ring: no picture shines through between them.
  gap: { margin: RING - 1, borderWidth: GAP + 1, borderColor: tide.bg },
});
