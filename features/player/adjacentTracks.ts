import {
  type BaseItemDto,
  type MediaSourceInfo,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client/models";
import { listedMediaSource } from "@/features/downloads/listedMediaSource";
import {
  type DownloadedTrackIndexes,
  recordedTracks,
} from "@/features/downloads/recordedTracks";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { burnedInDownloadSubtitle } from "@/features/player/trackMenu";
import type { Settings } from "@/utils/atoms/settings";
import {
  getDefaultPlaySettings,
  type PreviousIndexes,
} from "@/utils/jellyfin/getDefaultPlaySettings";
import { closestLanguageMatches } from "@/utils/jellyfin/languageMatch";
import { getSeriesTrackMemory } from "@/utils/seriesTrackMemory";

/**
 * With no language chosen, whether the app itself started `playing` without
 * subtitles: because its audio is in a language the device uses, say. The next
 * episode's audio may not be. A server that left them off made that choice.
 */
const offByDefault = (
  item: BaseItemDto,
  settings: Settings,
  playing: MediaSourceInfo,
): boolean => {
  const byMode =
    (settings.subtitleMode ?? SubtitlePlaybackMode.Default) !==
    SubtitlePlaybackMode.Default;
  if (!byMode && (playing.DefaultSubtitleStreamIndex ?? -1) < 0) return false;
  return (
    getDefaultPlaySettings({ ...item, MediaSources: [playing] }, settings)
      .subtitleIndex === SUBTITLES_OFF
  );
};

/**
 * Whether subtitles are off only because the file playing has none in the
 * language this viewer watches the show with. Carried on as a choice, that
 * would leave them off for every episode after it.
 */
const offForWantOfTrack = (
  item: BaseItemDto,
  settings: Settings,
  playing: MediaSourceInfo | null | undefined,
): boolean => {
  const remembered =
    settings.rememberSubtitleSelections && item.SeriesId
      ? getSeriesTrackMemory(item.SeriesId)?.subtitleLang
      : undefined;
  if (remembered === "off") return false;
  if (!remembered && settings.subtitleMode === SubtitlePlaybackMode.None) {
    return false;
  }
  const wanted =
    remembered ?? settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName;
  if (!playing) return false;
  if (!wanted) return offByDefault(item, settings, playing);
  const subtitles = (playing.MediaStreams ?? []).filter(
    (stream) => stream.Type === "Subtitle",
  );
  return (
    closestLanguageMatches(subtitles, wanted, (s) => s.Language).length === 0
  );
};

/** The version and tracks `item` plays with when it follows another. */
export const adjacentTracks = ({
  item,
  settings,
  previous,
  playing,
  offline,
  nextDownload,
}: {
  item: BaseItemDto;
  settings: Settings;
  /** A subtitle downloaded for the file playing alone is `undefined`. */
  previous: PreviousIndexes;
  playing: MediaSourceInfo | null | undefined;
  offline: boolean;
  nextDownload?: {
    mediaSource?: MediaSourceInfo | null;
    userData?: DownloadedTrackIndexes | null;
  };
}) => {
  const subtitleIndex =
    previous.subtitleIndex === SUBTITLES_OFF &&
    offForWantOfTrack(item, settings, playing)
      ? undefined
      : previous.subtitleIndex;
  // Offline the next episode's file can be another version than the server's first.
  const resolved = getDefaultPlaySettings(
    nextDownload?.mediaSource
      ? {
          ...item,
          MediaSources: [
            listedMediaSource({
              ...nextDownload,
              mediaSource: nextDownload.mediaSource,
            }),
          ],
        }
      : item,
    settings,
    {
      indexes: { ...previous, subtitleIndex },
      source: playing ?? undefined,
      offline,
    },
  );
  // What does not carry over is what the download recorded.
  const recorded = recordedTracks(nextDownload?.userData);
  // Its file may never have reached the device.
  const recordedSubtitle =
    recorded?.subtitleStreamIndex === undefined ||
    recorded.subtitleStreamIndex === SUBTITLES_OFF ||
    resolved.mediaSource?.MediaStreams?.some(
      ({ Type, Index }) =>
        Type === "Subtitle" && Index === recorded.subtitleStreamIndex,
    );
  return {
    mediaSource: resolved.mediaSource,
    audioIndex:
      recorded && !resolved.carried?.audio
        ? recorded.audioStreamIndex
        : resolved.audioIndex,
    // One burned into the next file shows whatever carries over.
    subtitleIndex:
      burnedInDownloadSubtitle(nextDownload)?.Index ??
      (recorded && recordedSubtitle && !resolved.carried?.subtitle
        ? recorded.subtitleStreamIndex
        : resolved.subtitleIndex),
  };
};
