import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { PLAYER_CHROME } from "./constants";

const CLEAR = withAlpha(tide.reader, 0);
const TEXT_SHADE = withAlpha(tide.reader, PLAYER_CHROME.SHADE_AT_TEXT);
const EDGE_SHADE = withAlpha(tide.reader, PLAYER_CHROME.SHADE_AT_EDGE);
const HALF_SHADE = withAlpha(tide.reader, PLAYER_CHROME.SHADE_AT_TEXT * 0.4);

/** How far along a gradient the controls end, for controls this tall. */
const share = (height: number) => height / (height + PLAYER_CHROME.SHADE_FADE);

/**
 * What the controls stand on: a dim over the picture and a gradient at each
 * end, so white text reads on a white frame. It is still deep enough where the
 * controls end, and fades out past them without an edge.
 */
export const PlayerScrim = ({
  topHeight,
  bottomHeight,
}: {
  topHeight: number;
  bottomHeight: number;
}) => {
  const top = share(topHeight);
  const bottom = share(bottomHeight);
  return (
    <View pointerEvents='none' style={StyleSheet.absoluteFill}>
      <View style={styles.dim} />
      <LinearGradient
        colors={[EDGE_SHADE, TEXT_SHADE, HALF_SHADE, CLEAR]}
        locations={[0, top, top + (1 - top) * 0.45, 1]}
        style={[styles.top, { height: topHeight + PLAYER_CHROME.SHADE_FADE }]}
      />
      <LinearGradient
        colors={[CLEAR, HALF_SHADE, TEXT_SHADE, EDGE_SHADE]}
        locations={[0, (1 - bottom) * 0.55, 1 - bottom, 1]}
        style={[
          styles.bottom,
          { height: bottomHeight + PLAYER_CHROME.SHADE_FADE },
        ]}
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
