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
