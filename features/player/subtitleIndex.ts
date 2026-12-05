// The one subtitle index space; only this module encodes it.
export const SUBTITLES_OFF = -1;

// A block, not one sentinel: next-episode carry-over must know which sidecar showed.
export const LOCAL_SUBTITLE_INDEX_BASE = -100;

export const localSubtitleIndex = (position: number): number =>
  LOCAL_SUBTITLE_INDEX_BASE - position;

export const localSubtitlePosition = (index: number): number =>
  LOCAL_SUBTITLE_INDEX_BASE - index;

// Open-ended, so the native -1000 sentinel matches.
export const isLocalSubtitleIndex = (
  index: number | null | undefined,
): index is number =>
  typeof index === "number" && index <= LOCAL_SUBTITLE_INDEX_BASE;

export const toServerSubtitleIndex = (
  index: number | null | undefined,
): number =>
  index == null || isLocalSubtitleIndex(index) ? SUBTITLES_OFF : index;
