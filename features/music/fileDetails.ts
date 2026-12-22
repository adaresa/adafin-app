import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";

const MEGABYTE = 1024 * 1024;

/** "Original quality · FLAC · 912 kbps · 44.1 kHz · 32.1 MB": the song's file, for who asks. */
export const musicFileDetails = (
  t: TFunction,
  source: MediaSourceInfo | null | undefined,
  isTranscoding: boolean,
): string | undefined => {
  const audio = source?.MediaStreams?.find((stream) => stream.Type === "Audio");
  const facts = [
    audio?.Codec?.toUpperCase(),
    audio?.BitRate ? `${Math.round(audio.BitRate / 1000)} kbps` : undefined,
    audio?.SampleRate
      ? `${(audio.SampleRate / 1000).toFixed(1)} kHz`
      : undefined,
    source?.Size ? `${(source.Size / MEGABYTE).toFixed(1)} MB` : undefined,
  ].filter(Boolean);
  if (facts.length === 0) return undefined;
  return [
    isTranscoding ? t("music.file.converted") : t("music.file.original"),
    ...facts,
  ].join(" · ");
};
