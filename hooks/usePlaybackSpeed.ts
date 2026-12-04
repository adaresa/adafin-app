import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import type { Settings } from "@/utils/atoms/settings";

/** The item's own speed, else its series', else the default. */
const usePlaybackSpeed = (
  item: BaseItemDto | null,
  settings: Settings | null,
): { readonly playbackSpeed: number } => {
  const playbackSpeed = useMemo(() => {
    if (!settings || !item) {
      return 1.0;
    }

    let selectedPlaybackSpeed = settings.defaultPlaybackSpeed;

    if (item.SeriesId && settings.playbackSpeedPerShow[item.SeriesId]) {
      selectedPlaybackSpeed = settings.playbackSpeedPerShow[item.SeriesId];
    }

    if (item.Id && settings.playbackSpeedPerMedia[item.Id] !== undefined) {
      selectedPlaybackSpeed = settings.playbackSpeedPerMedia[item.Id];
    }

    return selectedPlaybackSpeed;
  }, [
    item?.Id,
    item?.SeriesId,
    settings?.defaultPlaybackSpeed,
    settings?.playbackSpeedPerMedia,
    settings?.playbackSpeedPerShow,
  ]);

  return { playbackSpeed };
};

export default usePlaybackSpeed;
