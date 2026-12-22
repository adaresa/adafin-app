import { LinearGradient } from "expo-linear-gradient";
import { Platform, StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MINI_PLAYER_GAP,
  MINI_PLAYER_HEIGHT,
  MINI_PLAYER_TAB_BAR_TOP,
} from "@/constants/Music";
import { tide, withAlpha } from "@/design/colors";
import { duration } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";

/** The fade above the mini player. */
const RISE = 28;
/** On iOS the fade lies over the system's tab bar, so it ends just inside it. */
const IOS_OVERLAP = 14;

const CLEAR = withAlpha(tide.bg, 0);
const SHADE = withAlpha(tide.bg, 0.94);

/**
 * The page fades out behind the mini player, so no half line of text shows in
 * the gap between it and the tab bar. On Android it goes under the bar the app
 * draws and runs on to the window's edge.
 */
export function MiniPlayerScrim() {
  const { currentTrack } = useMusicPlayer();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  if (!currentTrack) return null;

  const tabBarTop = insets.bottom + MINI_PLAYER_TAB_BAR_TOP;
  const above = RISE + MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP;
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
        colors={[CLEAR, SHADE, SHADE, ios ? CLEAR : SHADE]}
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
