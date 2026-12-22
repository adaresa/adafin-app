import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MINI_PLAYER_GAP, MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";

// A pushed page: iOS's floating tab bar draws over it; on Android it already
// ends where the bar begins.
const TAB_BAR_CLEARANCE = Platform.OS === "ios" ? 76 : 0;
const END_SPACE = 24;

/** What a music page leaves free at its end: the tab bar, and the mini player while something plays. */
export const useMusicBottomPadding = (): number => {
  const insets = useSafeAreaInsets();
  const { currentTrack } = useMusicPlayer();
  return (
    END_SPACE +
    TAB_BAR_CLEARANCE +
    (Platform.OS === "ios" ? insets.bottom : 0) +
    (currentTrack ? MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP : 0)
  );
};
