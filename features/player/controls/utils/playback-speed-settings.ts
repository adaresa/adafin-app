import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { Settings } from "@/utils/atoms/settings";

export enum PlaybackSpeedScope {
  Media = "media",
  Show = "show",
  All = "all",
}

interface ClearConflictingSettingsResult {
  readonly updatedPerMedia: Settings["playbackSpeedPerMedia"];
  readonly updatedPerShow: Settings["playbackSpeedPerShow"];
}

// Drops the narrower speeds that would override one set at this scope.
const clearConflictingSettings = (
  scope: PlaybackSpeedScope,
  item: BaseItemDto | undefined,
  perMedia: Settings["playbackSpeedPerMedia"],
  perShow: Settings["playbackSpeedPerShow"],
): ClearConflictingSettingsResult => {
  const updatedPerMedia = { ...perMedia };
  const updatedPerShow = { ...perShow };

  if (scope === "all") {
    if (item?.Id && updatedPerMedia[item.Id] !== undefined) {
      delete updatedPerMedia[item.Id];
    }
    if (item?.SeriesId && updatedPerShow[item.SeriesId] !== undefined) {
      delete updatedPerShow[item.SeriesId];
    }
  } else if (scope === "media") {
    if (item?.SeriesId && updatedPerShow[item.SeriesId] !== undefined) {
      delete updatedPerShow[item.SeriesId];
    }
  } else if (scope === "show") {
    if (item?.Id && updatedPerMedia[item.Id] !== undefined) {
      delete updatedPerMedia[item.Id];
    }
  }

  return { updatedPerMedia, updatedPerShow };
};

export const updatePlaybackSpeedSettings = (
  speed: number,
  scope: PlaybackSpeedScope,
  item: BaseItemDto | undefined,
  settings: Settings,
  updateSettings: (updates: Partial<Settings>) => void,
): void => {
  const { updatedPerMedia, updatedPerShow } = clearConflictingSettings(
    scope,
    item,
    settings.playbackSpeedPerMedia,
    settings.playbackSpeedPerShow,
  );

  if (scope === "all") {
    updateSettings({
      defaultPlaybackSpeed: speed,
      playbackSpeedPerMedia: updatedPerMedia,
      playbackSpeedPerShow: updatedPerShow,
    });
  } else if (scope === "media" && item?.Id) {
    updatedPerMedia[item.Id] = speed;
    updateSettings({
      playbackSpeedPerMedia: updatedPerMedia,
      playbackSpeedPerShow: updatedPerShow,
    });
  } else if (scope === "show" && item?.SeriesId) {
    updatedPerShow[item.SeriesId] = speed;
    updateSettings({
      playbackSpeedPerShow: updatedPerShow,
      playbackSpeedPerMedia: updatedPerMedia,
    });
  }
};
