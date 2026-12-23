import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useRef } from "react";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { useOfflineMode } from "@/providers/OfflineModeProvider";

/** Plays an episode from where it was left, with the tracks the show was last watched in. */
export function useTVPlayEpisode() {
  const offline = useOfflineMode();
  const playMedia = usePlayMedia();
  // A new function on some renders: read at the press, so the row's cards keep theirs.
  const latest = useRef(playMedia);
  latest.current = playMedia;

  return useCallback(
    (episode: BaseItemDto, { fromStart = false } = {}) => {
      if (!episode.Id) return;
      void latest.current(
        {
          itemId: episode.Id,
          offline,
          playbackPositionTicks: fromStart
            ? 0
            : (episode.UserData?.PlaybackPositionTicks ?? 0),
        },
        { item: episode },
      );
    },
    [offline],
  );
}
