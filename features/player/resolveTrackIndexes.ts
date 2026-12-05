import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import {
  type DownloadedTrackIndexes,
  recordedTracks,
} from "@/features/downloads/recordedTracks";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import type { Settings } from "@/utils/atoms/settings";
import { getDefaultPlaySettings } from "@/utils/jellyfin/getDefaultPlaySettings";

// Precedence: the caller's pick, then offline the download record (the local
// file may lack the server source's streams), then a fresh resolution, then off.
export function resolveTrackIndexes(params: {
  item: BaseItemDto;
  settings: Settings;
  offline: boolean;
  downloaded?: DownloadedTrackIndexes | null;
  requested: {
    audioIndex?: number;
    subtitleIndex?: number;
    mediaSourceId?: string;
  };
}): { audioIndex: number | undefined; subtitleIndex: number } {
  const { item, settings, offline, requested } = params;
  const downloaded = recordedTracks(params.downloaded);

  // getDefaultPlaySettings reads MediaSources[0]; stream indexes are per source.
  const requestedSource = requested.mediaSourceId
    ? item.MediaSources?.find((s) => s.Id === requested.mediaSourceId)
    : undefined;

  const needsResolve =
    !offline &&
    (requested.audioIndex === undefined ||
      requested.subtitleIndex === undefined);

  const resolved = needsResolve
    ? getDefaultPlaySettings(
        requestedSource ? { ...item, MediaSources: [requestedSource] } : item,
        settings,
      )
    : null;

  return {
    audioIndex:
      requested.audioIndex ??
      (offline ? downloaded?.audioStreamIndex : undefined) ??
      resolved?.audioIndex,
    subtitleIndex:
      requested.subtitleIndex ??
      (offline ? downloaded?.subtitleStreamIndex : undefined) ??
      resolved?.subtitleIndex ??
      SUBTITLES_OFF,
  };
}
