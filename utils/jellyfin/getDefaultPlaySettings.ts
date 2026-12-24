import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { SubtitlePlaybackMode } from "@jellyfin/sdk/lib/generated-client";
import type { Bitrate } from "@/components/BitrateSelector";
import { AUTO_BITRATE } from "@/utils/bitrate";
import {
  accountLeavesSubtitlesOpen,
  deviceLanguages,
  deviceSubtitleLanguage,
  subtitlesForDevice,
} from "@/utils/jellyfin/deviceSubtitles";
import { closestLanguageMatches, langEq } from "@/utils/jellyfin/languageMatch";
import { getSeriesTrackMemory } from "@/utils/seriesTrackMemory";
import { type Settings } from "../atoms/settings";
import {
  AudioStreamRanker,
  StreamRanker,
  SubtitleStreamRanker,
} from "../streamRanker";
import { isAlternateVersion } from "./mediaSourceVersion";
import { ORIGINAL_LANGUAGE, supportsPerVersionUserData } from "./serverVersion";

export interface PlaySettings {
  item: BaseItemDto;
  /** Auto stays Auto: the player measures it when it asks for the stream. */
  bitrate: Bitrate;
  mediaSource?: MediaSourceInfo | null;
  audioIndex?: number;
  subtitleIndex?: number;
  /** Which tracks a previous selection or the series memory decided. */
  carried?: { audio: boolean; subtitle: boolean };
}

export interface PreviousIndexes {
  audioIndex?: number;
  subtitleIndex?: number;
}

/**
 * Matched through {@link langEq}, not string equality: the preference is a
 * 639-2/T code ("deu") while streams carry 639-2/B ("ger") or 639-1 ("de").
 * Only the closest tags compete ("pt-BR" over "por"), then the default track.
 * A forced track only covers foreign lines: "last" takes one when there is no
 * full track, "any" lets the default flag decide.
 */
function findTrackByLanguage(
  streams: MediaStream[],
  languageCode: string | undefined,
  streamType: "Audio" | "Subtitle",
  forced: "only" | "last" | "any" = "any",
): number | undefined {
  if (!languageCode) return undefined;

  const ofType = streams.filter(
    (s) => s.Type === streamType && (forced !== "only" || s.IsForced),
  );
  const match = (pool: MediaStream[]) =>
    closestLanguageMatches(pool, languageCode, (s) => s.Language);
  // Ranked on their own, so a closer tag on a forced track ("fra" against
  // "fr-FR") cannot shut the full ones out.
  const full =
    forced === "last" ? match(ofType.filter((s) => !s.IsForced)) : [];
  const candidates = full.length > 0 ? full : match(ofType);

  const defaultTrack = candidates.find((s) => s.IsDefault);
  return defaultTrack?.Index ?? candidates[0]?.Index;
}

/** The subtitle index the subtitle mode picks, -1 for off. */
function applySubtitleMode(
  streams: MediaStream[],
  settings: Settings,
  defaultIndex: number,
  audioLanguage: string | undefined,
  chosenLanguageCode: string | undefined,
): number {
  const subtitleStreams = streams.filter((s) => s.Type === "Subtitle");
  const firstFull =
    subtitleStreams.find((s) => !s.IsForced) ?? subtitleStreams[0];
  const mode = settings.subtitleMode ?? SubtitlePlaybackMode.Default;
  const subtitleLanguageCode =
    chosenLanguageCode ??
    (mode === SubtitlePlaybackMode.Default || mode === SubtitlePlaybackMode.None
      ? undefined
      : deviceSubtitleLanguage(streams, mode, audioLanguage));

  switch (mode) {
    case SubtitlePlaybackMode.None:
      return -1;

    case SubtitlePlaybackMode.OnlyForced: {
      const forcedMatch = findTrackByLanguage(
        streams,
        subtitleLanguageCode,
        "Subtitle",
        "only",
      );
      if (forcedMatch !== undefined) return forcedMatch;
      const anyForced = subtitleStreams.find((s) => s.IsForced);
      return anyForced?.Index ?? -1;
    }

    case SubtitlePlaybackMode.Always: {
      const alwaysMatch = findTrackByLanguage(
        streams,
        subtitleLanguageCode,
        "Subtitle",
        "last",
      );
      if (alwaysMatch !== undefined) return alwaysMatch;
      return firstFull?.Index ?? defaultIndex;
    }

    case SubtitlePlaybackMode.Smart: {
      // On only when the audio is not already in the subtitle language.
      if (audioLanguage && subtitleLanguageCode) {
        if (langEq(audioLanguage, subtitleLanguageCode)) {
          return -1;
        }
      }
      const smartMatch = findTrackByLanguage(
        streams,
        subtitleLanguageCode,
        "Subtitle",
        "last",
      );
      return smartMatch ?? firstFull?.Index ?? -1;
    }
    default:
      if (subtitleLanguageCode) {
        const langMatch = findTrackByLanguage(
          streams,
          subtitleLanguageCode,
          "Subtitle",
        );
        if (langMatch !== undefined) return langMatch;
        return defaultIndex;
      }
      return accountLeavesSubtitlesOpen()
        ? subtitlesForDevice(
            streams,
            defaultIndex,
            audioLanguage,
            deviceLanguages(),
          )
        : defaultIndex;
  }
}

/**
 * The version of `item` matching the one played before it, by Name as
 * jellyfin-web does: Jellyfin 12 gives each episode's versions fresh source IDs.
 */
export function getMatchingMediaSource(
  item: BaseItemDto,
  previousSource?: MediaSourceInfo,
): MediaSourceInfo | undefined {
  const sources = item.MediaSources;
  if (sources && sources.length > 1 && previousSource?.Name) {
    const match = sources.find((s) => s.Name === previousSource.Name);
    if (match) return match;
  }
  return sources?.[0];
}

/**
 * Where to start `item` when advancing onto it with `mediaSource`. The item's
 * UserData is its primary version's; on Jellyfin 12 each version has its own,
 * so an alternate version starts from the top. Older or unknown servers share
 * one resume point.
 */
export function getAdjacentStartTicks(
  item: BaseItemDto,
  mediaSource: MediaSourceInfo | null | undefined,
  offline: boolean,
  serverVersion?: string | null,
): number | null | undefined {
  // Offline keeps the download record's position: its item lists every
  // server version, so the source picked here need not be the one on disk.
  return !offline &&
    supportsPerVersionUserData(serverVersion) &&
    isAlternateVersion(item.Id, item.MediaSources, mediaSource?.Id)
    ? 0
    : item.UserData?.PlaybackPositionTicks;
}

/**
 * @param previous - Track picks to carry over (sequential play) and, online,
 *   the version to keep. With `pickedOn`, the indexes are picks for this same
 *   item on another of its versions, each on the version named.
 */
export function getDefaultPlaySettings(
  item: BaseItemDto | null | undefined,
  settings: Settings | null,
  previous?: {
    indexes?: PreviousIndexes;
    source?: MediaSourceInfo;
    // A downloaded item lists every server version, not only the one on disk.
    offline?: boolean;
    // Carried whatever the remember settings say; those govern carrying to
    // the next item and the series memory.
    pickedOn?: { audio?: MediaSourceInfo; subtitle?: MediaSourceInfo };
  },
): PlaySettings {
  const bitrate = settings?.defaultBitrate ?? AUTO_BITRATE;

  if (!item) {
    return { item: {} as BaseItemDto, bitrate };
  }

  // Live TV programs have no media sources.
  if (item.Type === "Program") {
    return { item, bitrate };
  }

  const mediaSource = previous?.offline
    ? item.MediaSources?.[0]
    : getMatchingMediaSource(item, previous?.source);
  const streams = mediaSource?.MediaStreams ?? [];

  let audioIndex = mediaSource?.DefaultAudioStreamIndex;
  let subtitleIndex = mediaSource?.DefaultSubtitleStreamIndex ?? -1;

  let matchedPreviousAudio = false;
  let matchedPreviousSubtitle = false;

  const picked = previous?.pickedOn;
  const subtitleSource = picked ? picked.subtitle : previous?.source;
  const audioSource = picked ? picked.audio : previous?.source;
  if (previous?.indexes && settings) {
    if (
      subtitleSource &&
      (picked || settings.rememberSubtitleSelections) &&
      previous.indexes.subtitleIndex !== undefined
    ) {
      const ranker = new StreamRanker(new SubtitleStreamRanker());
      const result = {
        DefaultSubtitleStreamIndex: subtitleIndex,
        matched: false,
      };
      ranker.rankStream(
        previous.indexes.subtitleIndex,
        subtitleSource,
        streams,
        result,
      );
      // `matched` also covers a deliberate "off" (-1) and a match that equals
      // the default.
      if (result.matched) {
        subtitleIndex = result.DefaultSubtitleStreamIndex;
        matchedPreviousSubtitle = true;
      }
    }

    if (
      audioSource &&
      (picked || settings.rememberAudioSelections) &&
      previous.indexes.audioIndex !== undefined
    ) {
      const ranker = new StreamRanker(new AudioStreamRanker());
      const result = { DefaultAudioStreamIndex: audioIndex, matched: false };
      ranker.rankStream(
        previous.indexes.audioIndex,
        audioSource,
        streams,
        result,
      );
      if (result.matched) {
        audioIndex = result.DefaultAudioStreamIndex;
        matchedPreviousAudio = true;
      }
    }
  }

  // Per-series memory beats server defaults; the carry-over above is fresher
  // and wins when it matched.
  if (item.Type === "Episode" && item.SeriesId && settings) {
    const memory = getSeriesTrackMemory(item.SeriesId);
    if (memory) {
      if (
        settings.rememberAudioSelections &&
        !matchedPreviousAudio &&
        memory.audioLang
      ) {
        const match = findTrackByLanguage(streams, memory.audioLang, "Audio");
        if (match !== undefined) {
          audioIndex = match;
          matchedPreviousAudio = true;
        }
      }
      if (settings.rememberSubtitleSelections && !matchedPreviousSubtitle) {
        if (memory.subtitleLang === "off") {
          subtitleIndex = -1;
          matchedPreviousSubtitle = true;
        } else if (memory.subtitleLang) {
          const match = findTrackByLanguage(
            streams,
            memory.subtitleLang,
            "Subtitle",
            memory.subtitleForced ? "only" : "last",
          );
          if (match !== undefined) {
            subtitleIndex = match;
            matchedPreviousSubtitle = true;
          }
        }
      }
    }
  }

  // Language preferences and subtitle mode apply on every path, or a player
  // would keep the server profile's default subtitle. With no preference and
  // mode Default the server's picks stay, but for subtitles in a language the
  // device doesn't use.
  if (settings) {
    const preferredAudioLanguage =
      settings.defaultAudioLanguage?.ThreeLetterISOLanguageName ?? undefined;
    // The original-language sentinel is no ISO code: the server already
    // resolved it into DefaultAudioStreamIndex.
    const audioLanguageCode =
      preferredAudioLanguage === ORIGINAL_LANGUAGE
        ? undefined
        : preferredAudioLanguage;
    const subtitleLanguageCode =
      settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName ?? undefined;

    if (!matchedPreviousAudio && audioLanguageCode) {
      const langMatch = findTrackByLanguage(
        streams,
        audioLanguageCode,
        "Audio",
      );
      if (langMatch !== undefined) {
        audioIndex = langMatch;
      }
    }

    const selectedAudioTrack = streams.find(
      (s) => s.Type === "Audio" && s.Index === audioIndex,
    );
    const selectedAudioLanguage =
      selectedAudioTrack?.Language ??
      selectedAudioTrack?.DisplayTitle ??
      undefined;

    if (!matchedPreviousSubtitle) {
      subtitleIndex = applySubtitleMode(
        streams,
        settings,
        subtitleIndex,
        selectedAudioLanguage,
        subtitleLanguageCode,
      );
    }
  }

  return {
    item,
    bitrate,
    mediaSource,
    audioIndex: audioIndex ?? undefined,
    subtitleIndex: subtitleIndex ?? undefined,
    carried: { audio: matchedPreviousAudio, subtitle: matchedPreviousSubtitle },
  };
}
