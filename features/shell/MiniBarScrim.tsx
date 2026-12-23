import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { tide, withAlpha } from "@/design/colors";
import { duration } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useMiniBarsSpace } from "./miniBars";
import { useTabBarTop } from "./TabBarTop";

/** The fade above the bars. */
const RISE = 28;

const CLEAR = withAlpha(tide.bg, 0);

/**
 * The page fades out behind the bars and the tab bar, down to the window's
 * edge: no half line of text or bright poster shows in the gaps between them.
 */
export function MiniBarScrim() {
  const space = useMiniBarsSpace();
  const tabBarTop = useTabBarTop();
  const reduceMotion = useReduceMotion();
  if (!space) return null;

  const height = RISE + space + tabBarTop;
  return (
    <Animated.View
      pointerEvents='none'
      entering={reduceMotion ? undefined : FadeIn.duration(duration.base)}
      exiting={reduceMotion ? undefined : FadeOut.duration(duration.base)}
      style={[styles.scrim, { height }]}
    >
      <LinearGradient
        colors={[CLEAR, tide.bg, tide.bg]}
        locations={[0, (RISE + MINI_PLAYER_HEIGHT * 0.6) / height, 1]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
