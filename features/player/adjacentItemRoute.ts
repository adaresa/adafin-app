import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { DownloadedTrackIndexes } from "@/features/downloads/recordedTracks";
import { adjacentTracks } from "@/features/player/adjacentTracks";
import { routeTrackSelection } from "@/features/player/routeTrackIndexes";
import type { Settings } from "@/utils/atoms/settings";
import { getAdjacentStartTicks } from "@/utils/jellyfin/getDefaultPlaySettings";

interface AdjacentItemInput {
  item: BaseItemDto;
  settings: Settings;
  route: {
    audioIndex: string | undefined;
    subtitleIndex: string | undefined;
    bitrateValue: string | undefined;
  };
  offline: boolean;
  playing: {
    mediaSource: MediaSourceInfo | null | undefined;
    downloaded: DownloadedTrackIndexes | null | undefined;
  };
  nextDownload:
    | {
        mediaSource?: MediaSourceInfo | null;
        userData?: DownloadedTrackIndexes | null;
      }
    | undefined;
  serverVersion: string | null | undefined;
}

export const adjacentItemRoute = ({
  item,
  settings,
  route,
  offline,
  playing,
  nextDownload,
  serverVersion,
}: AdjacentItemInput): Record<string, string | undefined> => {
  const previousIndexes = routeTrackSelection({
    audioIndex: route.audioIndex,
    subtitleIndex: route.subtitleIndex,
    offline,
    downloaded: playing.downloaded,
  });

  const { mediaSource, audioIndex, subtitleIndex } = adjacentTracks({
    item,
    settings,
    previous: previousIndexes,
    playing: playing.mediaSource,
    offline,
    nextDownload,
  });

  return {
    ...(offline && { offline: "true" }),
    itemId: item.Id ?? "",
    audioIndex: audioIndex?.toString() ?? "",
    subtitleIndex: subtitleIndex?.toString() ?? "",
    mediaSourceId: mediaSource?.Id ?? "",
    bitrateValue: route.bitrateValue?.toString(),
    playbackPosition:
      getAdjacentStartTicks(
        item,
        mediaSource,
        offline,
        serverVersion,
      )?.toString() ?? "",
  };
};
