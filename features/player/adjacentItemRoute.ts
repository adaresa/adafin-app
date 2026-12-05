import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  type DownloadedTrackIndexes,
  recordedTracks,
} from "@/features/downloads/recordedTracks";
import { routeTrackSelection } from "@/features/player/routeTrackIndexes";
import type { Settings } from "@/utils/atoms/settings";
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "@/utils/jellyfin/getDefaultPlaySettings";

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

  // Offline the next episode's file can be another version than the server's first.
  const {
    mediaSource,
    audioIndex: defaultAudioIndex,
    subtitleIndex: defaultSubtitleIndex,
    carried,
  } = getDefaultPlaySettings(
    nextDownload?.mediaSource
      ? { ...item, MediaSources: [nextDownload.mediaSource] }
      : item,
    settings,
    {
      indexes: previousIndexes,
      source: playing.mediaSource ?? undefined,
      offline,
    },
  );
  // What does not carry over is what the download recorded.
  const recorded = recordedTracks(nextDownload?.userData);
  const audioIndex =
    recorded && !carried?.audio ? recorded.audioStreamIndex : defaultAudioIndex;
  const subtitleIndex =
    recorded && !carried?.subtitle
      ? recorded.subtitleStreamIndex
      : defaultSubtitleIndex;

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
