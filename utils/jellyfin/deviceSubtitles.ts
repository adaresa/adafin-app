import {
  type MediaStream,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client";
import { getLocales } from "expo-localization";
import { userAtom } from "@/utils/atoms/api";
import { closestLanguageMatches, langEq } from "@/utils/jellyfin/languageMatch";
import { store } from "@/utils/store";

// A device says which Norwegian; files are mostly tagged with plain "nor".
const NORWEGIAN = new Set(["nb", "nn"]);

/**
 * The device's languages, in its order. Each full tag comes before its bare
 * language, or an "en-US" phone would not know an "en-GB" track.
 */
export const deviceLanguages = (): string[] => [
  ...new Set(
    getLocales().flatMap(({ languageTag, languageCode }) =>
      [
        languageTag,
        languageCode,
        languageCode && NORWEGIAN.has(languageCode) ? "no" : undefined,
      ].filter((tag): tag is string => Boolean(tag)),
    ),
  ),
];

/**
 * Whether the account itself never chose subtitles on the server. The app's own
 * copy of that choice only arrives once its settings are opened.
 */
export const accountLeavesSubtitlesOpen = (): boolean => {
  const config = store.get(userAtom)?.Configuration;
  return (
    !config?.SubtitleLanguagePreference &&
    (config?.SubtitleMode ?? SubtitlePlaybackMode.Default) ===
      SubtitlePlaybackMode.Default
  );
};

/**
 * The language a subtitle mode works with when none was chosen: the first of
 * the device's that has a track. "Smart" asks whether the audio is understood
 * first, so there the audio's language comes before.
 */
export const deviceSubtitleLanguage = (
  streams: MediaStream[],
  mode: SubtitlePlaybackMode,
  audioLanguage: string | undefined,
): string | undefined => {
  if (store.get(userAtom)?.Configuration?.SubtitleLanguagePreference) {
    return undefined;
  }
  const languages = deviceLanguages();
  const understood =
    mode === SubtitlePlaybackMode.Smart
      ? languages.find((language) => langEq(language, audioLanguage))
      : undefined;
  return (
    understood ??
    languages.find((language) =>
      streams.some(
        (stream) =>
          stream.Type === "Subtitle" &&
          (mode !== SubtitlePlaybackMode.OnlyForced || stream.IsForced) &&
          langEq(language, stream.Language),
      ),
    )
  );
};

const UNKNOWN_LANGUAGE = new Set(["und", "unk", "mis", "mul", "zxx"]);

/**
 * The subtitles for someone who never chose any: what the server picked, unless
 * that is in a language their device doesn't use. Files flag a default track
 * for whoever made them, so an English show can arrive with Estonian on.
 * Never turns subtitles on where the server left them off.
 */
export const subtitlesForDevice = (
  streams: MediaStream[],
  serverIndex: number,
  audioLanguage: string | undefined,
  languages: string[],
): number => {
  const subtitles = streams.filter((stream) => stream.Type === "Subtitle");
  const picked = subtitles.find((stream) => stream.Index === serverIndex);
  const speaks = (language: string | null | undefined) =>
    languages.some((own) => langEq(own, language));
  if (
    languages.length === 0 ||
    !picked?.Language ||
    UNKNOWN_LANGUAGE.has(picked.Language.toLowerCase()) ||
    speaks(picked.Language)
  ) {
    return serverIndex;
  }

  const firstIn = (tracks: MediaStream[]): number | undefined => {
    for (const language of languages) {
      const matches = closestLanguageMatches(
        tracks,
        language,
        (track) => track.Language,
      );
      const match = matches.find((track) => track.IsDefault) ?? matches[0];
      if (match) return match.Index;
    }
    return undefined;
  };
  // Forced tracks only translate the odd foreign line, so they fit audio that
  // is understood and are no help with audio that isn't.
  return speaks(audioLanguage)
    ? (firstIn(subtitles.filter((track) => track.IsForced)) ?? -1)
    : (firstIn(subtitles.filter((track) => !track.IsForced)) ?? serverIndex);
};
