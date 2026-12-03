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
  /** The episode to move to. */
  item: BaseItemDto;
  settings: Settings;
  /** The route of what plays now. */
  route: {
    audioIndex: string | undefined;
    subtitleIndex: string | undefined;
    bitrateValue: string | undefined;
  };
  offline: boolean;
  /** What plays now: its source, and offline its download record's tracks. */
  playing: {
    mediaSource: MediaSourceInfo | null | undefined;
    downloaded: DownloadedTrackIndexes | null | undefined;
  };
  /** Offline, the next episode's own file and the tracks it was downloaded with. */
  nextDownload:
    | {
        mediaSource?: MediaSourceInfo | null;
        userData?: DownloadedTrackIndexes | null;
      }
    | undefined;
  serverVersion: string | null | undefined;
}

/**
 * The player route of the previous or next episode, carrying over the tracks
 * that play now as the player and its menus resolve them.
 */
export const adjacentItemRoute = ({
  item,
  settings,
  route,
  offline,
  playing,
  nextDownload,
  serverVersion,
}: AdjacentItemInput): Record<string, string | undefined> => {
  // A download opens with no track in its route and plays the ones its record names.
  const previousIndexes = routeTrackSelection({
    audioIndex: route.audioIndex,
    subtitleIndex: route.subtitleIndex,
    offline,
    downloaded: playing.downloaded,
  });

  // Offline the next episode plays its own file, which can be another
  // version than the server's first, with the tracks its download recorded.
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
