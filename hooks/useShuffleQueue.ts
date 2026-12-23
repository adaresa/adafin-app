import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useSetAtom } from "jotai";
import { useCallback, useRef } from "react";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useSettings } from "@/utils/atoms/settings";
import { shuffleQueueAtom } from "@/utils/atoms/shuffleQueue";
import { toBitrateRequest } from "@/utils/bitrate";
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "@/utils/jellyfin/getDefaultPlaySettings";
import { shuffle } from "@/utils/shuffle";

/** Not a "Virtual" placeholder: a missing or unaired episode has no file. */
export const playableQueueItems = (candidates: BaseItemDto[]): BaseItemDto[] =>
  candidates.filter((item) => item.Id && item.LocationType !== "Virtual");

interface StartQueueOptions {
  isOffline?: boolean;
}

/**
 * Play-queue control. `startQueue` stores the items in order and plays the
 * first; usePlaybackManager then walks it for next/previous. Normal play paths
 * call `clearShuffleQueue`, so a stale queue can't hijack a later playback.
 */
export const useShuffleQueue = () => {
  const playMedia = usePlayMedia();
  const { settings } = useSettings();
  const setShuffleQueue = useSetAtom(shuffleQueueAtom);
  // For getAdjacentStartTicks. Cached will do: servers don't downgrade.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  // usePlayMedia changes every render, and these callbacks go into header
  // options set from an effect: a ref keeps them stable.
  const latest = useRef({ playMedia, settings, serverVersion });
  latest.current = { playMedia, settings, serverVersion };

  const clearShuffleQueue = useCallback(() => {
    setShuffleQueue(null);
  }, [setShuffleQueue]);

  /** Returns false when nothing in `candidates` can be played. */
  const startQueue = useCallback(
    (candidates: BaseItemDto[], options: StartQueueOptions = {}): boolean => {
      const items = playableQueueItems(candidates);
      if (items.length === 0) return false;

      setShuffleQueue({ items });

      const { playMedia, settings, serverVersion } = latest.current;
      const first = items[0];
      const { mediaSource, audioIndex, subtitleIndex, bitrate } =
        getDefaultPlaySettings(first, settings);

      void playMedia(
        {
          itemId: first.Id ?? "",
          audioIndex,
          // Without a file listed yet, "off" is no choice: the player works out the tracks.
          subtitleIndex: mediaSource ? subtitleIndex : undefined,
          mediaSourceId: mediaSource?.Id ?? undefined,
          bitrateValue: toBitrateRequest(bitrate),
          offline: options.isOffline ?? false,
          playbackPositionTicks:
            getAdjacentStartTicks(
              first,
              mediaSource,
              !!options.isOffline,
              serverVersion,
            ) ?? 0,
        },
        {
          preserveShuffleQueue: true,
          item: first,
          queueItemIds: items.map((item) => item.Id!),
        },
      );
      return true;
    },
    [setShuffleQueue],
  );

  const startShuffle = useCallback(
    (episodes: BaseItemDto[], options: StartQueueOptions = {}) =>
      startQueue(shuffle(episodes), options),
    [startQueue],
  );

  return { startQueue, startShuffle, clearShuffleQueue };
};
