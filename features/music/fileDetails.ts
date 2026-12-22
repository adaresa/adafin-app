import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { formatBitrate } from "@/utils/bitrate";

const MEGABYTE = 1024 * 1024;

/** "FLAC · 912 kbps · 44.1 kHz · 32.1 MB · Original quality": the song's file, for who asks. */
export const musicFileDetails = (
  t: TFunction,
  source: MediaSourceInfo | null | undefined,
  isTranscoding: boolean,
): string | undefined => {
  const audio = source?.MediaStreams?.find((stream) => stream.Type === "Audio");
  const facts = [
    audio?.Codec?.toUpperCase(),
    audio?.BitRate ? formatBitrate(audio.BitRate) : undefined,
    audio?.SampleRate
      ? `${(audio.SampleRate / 1000).toFixed(1)} kHz`
      : undefined,
    source?.Size ? `${(source.Size / MEGABYTE).toFixed(1)} MB` : undefined,
  ].filter(Boolean);
  if (facts.length === 0) return undefined;
  return [
    ...facts,
    isTranscoding ? t("music.file.converted") : t("music.file.original"),
  ].join(" · ");
};
