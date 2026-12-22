import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { getLocalPath } from "@/providers/AudioStorage";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";

/** Where a track stands in the player, and whether it can start now. */
export const useTrackRow = (track: BaseItemDto) => {
  const { playTrack, currentTrack, isPlaying, loadingTrackId } =
    useMusicPlayer();
  const { isConnected, serverConnected } = useNetworkStatus();
  const isCurrent = currentTrack?.Id === track.Id;
  const isOffline = !isConnected || serverConnected === false;
  return {
    playTrack,
    isCurrent,
    isPlaying: isCurrent && isPlaying,
    isLoading: loadingTrackId === track.Id,
    unavailable: isOffline && !getLocalPath(track.Id),
  };
};
