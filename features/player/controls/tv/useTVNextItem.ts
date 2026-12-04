import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import { useServerVersion } from "@/hooks/useServerVersion";
import type { Settings } from "@/utils/atoms/settings";
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "@/utils/jellyfin/getDefaultPlaySettings";

interface Params {
  nextItem: BaseItemDto | null | undefined;
  settings: Settings;
  audioIndex?: number;
  subtitleIndex?: number;
  mediaSource?: MediaSourceInfo | null;
  bitrateValue?: string;
  offline: boolean;
}

/**
 * Replaces the player with the next item, for autoplay. It carries the live
 * track picks, not the URL params the episode started with; the Next button
 * goes through the player's own goToNextItem when it has one.
 */
export function useTVNextItem({
  nextItem,
  settings,
  audioIndex,
  subtitleIndex,
  mediaSource,
  bitrateValue,
  offline,
}: Params) {
  const router = useRouter();
  // For where a matched alternate version starts. Cached will do: a server
  // does not go back a major version.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });

  return useCallback(() => {
    if (!nextItem || !settings) return;

    const {
      mediaSource: newMediaSource,
      audioIndex: defaultAudioIndex,
      subtitleIndex: defaultSubtitleIndex,
    } = getDefaultPlaySettings(nextItem, settings, {
      indexes: { subtitleIndex, audioIndex },
      source: mediaSource ?? undefined,
      offline,
    });

    const queryParams = new URLSearchParams({
      itemId: nextItem.Id ?? "",
      audioIndex: defaultAudioIndex?.toString() ?? "",
      subtitleIndex: defaultSubtitleIndex?.toString() ?? "",
      mediaSourceId: newMediaSource?.Id ?? "",
      bitrateValue: bitrateValue?.toString() ?? "",
      playbackPosition:
        getAdjacentStartTicks(
          nextItem,
          newMediaSource,
          offline,
          serverVersion,
        )?.toString() ?? "",
    }).toString();

    router.replace(`player/direct-player?${queryParams}` as any);
  }, [
    nextItem,
    settings,
    subtitleIndex,
    audioIndex,
    mediaSource,
    bitrateValue,
    router,
    offline,
    serverVersion,
  ]);
}
