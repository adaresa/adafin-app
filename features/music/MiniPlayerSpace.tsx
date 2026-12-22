import { View } from "react-native";
import { MINI_PLAYER_GAP, MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";

/**
 * Room for the mini player at the end of a page, while something plays. On its
 * own, so the player's every second does not render the page.
 */
export function MiniPlayerSpace() {
  const { currentTrack } = useMusicPlayer();
  return currentTrack ? (
    <View style={{ height: MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP }} />
  ) : null;
}
