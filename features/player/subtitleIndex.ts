/**
 * The one subtitle index space (server streams, off, client sidecars), carried
 * through routes, the native bridge and downloads. Only this module encodes it.
 */

/** Jellyfin's own "no subtitles" value; also what PlaybackInfo expects. */
export const SUBTITLES_OFF = -1;

/**
 * Base of the client-side sidecar block (subs only on the live player handle).
 * A block, not one sentinel: next-episode carry-over must know which showed.
 */
export const LOCAL_SUBTITLE_INDEX_BASE = -100;

/** Encode the k-th client-side sidecar of the current item. */
export const localSubtitleIndex = (position: number): number =>
  LOCAL_SUBTITLE_INDEX_BASE - position;

/** Inverse of {@link localSubtitleIndex}. Only meaningful for local indexes. */
export const localSubtitlePosition = (index: number): number =>
  LOCAL_SUBTITLE_INDEX_BASE - index;

/** Open-ended, so the old native -1000 sentinel and a larger block match. */
export const isLocalSubtitleIndex = (
  index: number | null | undefined,
): index is number =>
  typeof index === "number" && index <= LOCAL_SUBTITLE_INDEX_BASE;

/** A sidecar has no server identity, so it re-negotiates as "off". */
export const toServerSubtitleIndex = (
  index: number | null | undefined,
): number =>
  index == null || isLocalSubtitleIndex(index) ? SUBTITLES_OFF : index;
