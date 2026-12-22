import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { PLAYER_CHROME } from "./constants";

const CLEAR = withAlpha(tide.reader, 0);
const SHADE = withAlpha(tide.reader, PLAYER_CHROME.GRADIENT_OPACITY);

/**
 * What the controls stand on: a light dim over the picture and a gradient at
 * each end, as tall as the controls there, so white text reads on a white frame.
 */
export const PlayerScrim = ({
  topHeight,
  bottomHeight,
}: {
  topHeight: number;
  bottomHeight: number;
}) => {
  const top = topHeight + PLAYER_CHROME.GRADIENT_FADE;
  const bottom = bottomHeight + PLAYER_CHROME.GRADIENT_FADE;
  return (
    <View pointerEvents='none' style={StyleSheet.absoluteFill}>
      <View style={styles.dim} />
      <LinearGradient
        colors={[SHADE, SHADE, CLEAR]}
        locations={[0, topHeight / top, 1]}
        style={[styles.top, { height: top }]}
      />
      <LinearGradient
        colors={[CLEAR, SHADE, SHADE]}
        locations={[0, PLAYER_CHROME.GRADIENT_FADE / bottom, 1]}
        style={[styles.bottom, { height: bottom }]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(tide.reader, PLAYER_CHROME.DIM_OPACITY),
  },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0 },
});
