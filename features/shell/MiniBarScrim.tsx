import { LinearGradient } from "expo-linear-gradient";
import { Platform, StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { tide, withAlpha } from "@/design/colors";
import { duration } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useMiniBarsSpace } from "./miniBars";
import { useTabBarTop } from "./TabBarTop";

/** The fade above the bars. */
const RISE = 28;
/** On iOS the fade lies over the system's tab bar, so it ends just inside it. */
const IOS_OVERLAP = 14;

const CLEAR = withAlpha(tide.bg, 0);

/**
 * The page fades out behind the bars, so no half line of text shows in the gap
 * between them and the tab bar. On Android it goes under the bar the app
 * draws and runs on to the window's edge.
 */
export function MiniBarScrim() {
  const space = useMiniBarsSpace();
  const tabBarTop = useTabBarTop();
  const reduceMotion = useReduceMotion();
  if (!space) return null;

  const above = RISE + space;
  const ios = Platform.OS === "ios";
  const height = above + (ios ? IOS_OVERLAP : tabBarTop);
  return (
    <Animated.View
      pointerEvents='none'
      entering={reduceMotion ? undefined : FadeIn.duration(duration.base)}
      exiting={reduceMotion ? undefined : FadeOut.duration(duration.base)}
      style={[
        styles.scrim,
        { height, bottom: ios ? tabBarTop - IOS_OVERLAP : 0 },
      ]}
    >
      <LinearGradient
        colors={[CLEAR, tide.bg, tide.bg, ios ? CLEAR : tide.bg]}
        locations={[
          0,
          (RISE + MINI_PLAYER_HEIGHT * 0.6) / height,
          above / height,
          1,
        ]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { position: "absolute", left: 0, right: 0 },
});
