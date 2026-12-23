import type {
  BaseItemDto,
  UserItemDataDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import type { SelectedOptions } from "@/components/ItemContent";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { toBitrateRequest } from "@/utils/bitrate";

interface Options {
  item: BaseItemDto | null | undefined;
  selectedOptions: SelectedOptions | undefined;
  isOffline: boolean;
  isVersionPending: boolean;
  userData: UserItemDataDto | null | undefined;
}

/** Hands the page's choices to the player, from where the title was left or from its start. */
export function useTVItemPlay({
  item,
  selectedOptions,
  isOffline,
  isVersionPending,
  userData,
}: Options) {
  const playMedia = usePlayMedia();

  const navigateToPlayer = useCallback(
    (playbackPositionTicks: number) => {
      if (!item || !selectedOptions) return;

      // The chooser clears the shuffle queue and the auto-play chain, then picks the player.
      void playMedia(
        {
          itemId: item.Id!,
          audioIndex: selectedOptions.audioIndex,
          subtitleIndex: selectedOptions.subtitleIndex,
          mediaSourceId: selectedOptions.mediaSource?.Id ?? undefined,
          bitrateValue: toBitrateRequest(selectedOptions.bitrate),
          offline: isOffline,
          playbackPositionTicks,
        },
        { item },
      );
    },
    [item, selectedOptions, isOffline, playMedia],
  );

  return ({ fromStart = false } = {}) => {
    // The selected version's own resume point is still loading. The press is dropped
    // rather than the button disabled, which would hand its focus to a neighbour.
    if (!item || !selectedOptions || isVersionPending) return;
    navigateToPlayer(fromStart ? 0 : (userData?.PlaybackPositionTicks ?? 0));
  };
}
