import type { MediaStream } from "@jellyfin/sdk/lib/generated-client";

/** Jellyfin 12's added fields; their absence is the version gate. */
export type Jellyfin12MediaStream = MediaStream & {
  IsOriginal?: boolean | null;
  /** `Language` as a display name, in the server's language. */
  LocalizedLanguage?: string | null;
  /** The word the server appends to `DisplayTitle` for an original track. */
  LocalizedOriginal?: string | null;
};

const SERVER_ORIGINAL_FALLBACK = "Original";

/** The server's `DisplayTitle` separator. */
const TAG_SEPARATOR = " - ";

export const streamLanguageName = (
  stream: Jellyfin12MediaStream,
): string | undefined =>
  stream.LocalizedLanguage || stream.Language || undefined;

// Not toLocaleLowerCase: Turkish lowercases "I" to a dotless "ı".
const mentions = (label: string, word: string | null | undefined): boolean =>
  !!word && label.toLowerCase().includes(word.toLowerCase());

/**
 * Marks the original-language audio track, unless the label already says so
 * in any spelling (Jellyfin 12 appends its own word).
 */
export const tagOriginalAudioTrack = (
  label: string,
  stream: Jellyfin12MediaStream,
  originalLabel: string,
): string => {
  // A blank catalogue entry would leave a bare separator.
  if (stream.IsOriginal !== true || !originalLabel) return label;

  const alreadyTagged = [
    originalLabel,
    stream.LocalizedOriginal,
    SERVER_ORIGINAL_FALLBACK,
  ].some((word) => mentions(label, word));
  if (alreadyTagged) return label;

  return label ? `${label}${TAG_SEPARATOR}${originalLabel}` : originalLabel;
};

/** The names the server writes for codecs it does not just upper-case. */
const CODEC_NAMES: Record<string, string> = {
  ac3: "Dolby Digital",
  eac3: "Dolby Digital+",
  dca: "DTS",
};

const withoutTechnicalTags = (stream: MediaStream): string => {
  const codec = stream.Codec?.toLowerCase();
  const technical = new Set(
    [
      codec,
      codec && CODEC_NAMES[codec],
      stream.Profile,
      stream.ChannelLayout,
      stream.Channels ? `${stream.Channels} ch` : undefined,
      stream.LocalizedDefault,
      "Default",
      stream.LocalizedExternal,
      "External",
    ].flatMap((tag) => (tag ? [tag.toLowerCase()] : [])),
  );
  return (stream.DisplayTitle ?? "")
    .split(TAG_SEPARATOR)
    .filter((part) => part.trim() && !technical.has(part.trim().toLowerCase()))
    .join(TAG_SEPARATOR);
};

/**
 * Track names by stream index, without codec, channels and the like: "English",
 * "English - Forced". Tracks that would read the same keep the server's full
 * `DisplayTitle`. Pass one kind of track.
 */
export const simpleTrackLabels = (
  streams: readonly MediaStream[],
): Map<number, string> => {
  const labels = streams.map((stream) => {
    const full = stream.DisplayTitle || streamLanguageName(stream);
    return {
      index: stream.Index,
      full: full || `#${stream.Index}`,
      simple: withoutTechnicalTags(stream) || full || `#${stream.Index}`,
    };
  });
  const uses = new Map<string, number>();
  for (const { simple } of labels) {
    uses.set(simple, (uses.get(simple) ?? 0) + 1);
  }
  return new Map(
    labels.flatMap(({ index, full, simple }) =>
      index === undefined
        ? []
        : [[index, uses.get(simple) === 1 ? simple : full] as const],
    ),
  );
};
