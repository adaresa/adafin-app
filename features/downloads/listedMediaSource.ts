import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { buildSubtitleMenu } from "@/features/player/trackMenu";
import type { DownloadedTrackIndexes } from "./recordedTracks";

/**
 * A download's media source with only the subtitles its menu lists, for a track the app chooses
 * itself: one of the server's others would show nothing, with no row checked.
 */
export const listedMediaSource = ({
  mediaSource,
  userData,
}: {
  mediaSource: MediaSourceInfo;
  userData?: DownloadedTrackIndexes | null;
}): MediaSourceInfo => {
  const listed = new Set(
    buildSubtitleMenu(mediaSource.MediaStreams, {
      selectedIndex: SUBTITLES_OFF,
      offLabel: "",
      isTranscoding: false,
      offline: true,
      offlineTranscoded: userData?.isTranscoded
        ? { burnedInIndex: userData.subtitleStreamIndex }
        : undefined,
    }).map((row) => row.index),
  );
  const defaultIndex = mediaSource.DefaultSubtitleStreamIndex ?? SUBTITLES_OFF;
  return {
    ...mediaSource,
    DefaultSubtitleStreamIndex: listed.has(defaultIndex)
      ? defaultIndex
      : SUBTITLES_OFF,
    MediaStreams: mediaSource.MediaStreams?.filter(
      ({ Type, Index }) =>
        Type !== "Subtitle" || (Index !== undefined && listed.has(Index)),
    ),
  };
};
