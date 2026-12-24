import type { MediaStream } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * Who draws a subtitle: libass (styled), the page itself (text), libpgs
 * (Blu-ray pictures), or the server, into the video, for any other picture.
 */
export type SubtitleKind = "styled" | "text" | "pictures" | "burnedIn";

export const subtitleKind = (
  track: MediaStream | undefined,
): SubtitleKind | null => {
  if (!track) return null;
  const codec = track.Codec?.toLowerCase() ?? "";
  if (codec === "ass" || codec === "ssa") return "styled";
  if (track.IsTextSubtitleStream) return "text";
  return /pgs/.test(codec) ? "pictures" : "burnedIn";
};

/** Whether going from one to the other needs another video from the server. */
export const needsNewStream = (
  from: MediaStream | undefined,
  to: MediaStream | undefined,
): boolean =>
  subtitleKind(from) === "burnedIn" || subtitleKind(to) === "burnedIn";
