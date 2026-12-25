import { atom } from "jotai";
import { SUBTITLE_TIMING } from "@/constants/Playback";

/** Seconds the subtitles are moved, for the one video whose file needs it: positive is later. */
export const subtitleTimingAtom = atom<{
  itemId: string;
  seconds: number;
} | null>(null);

export const clampSubtitleTiming = (seconds: number): number =>
  Math.min(SUBTITLE_TIMING.max, Math.max(SUBTITLE_TIMING.min, seconds));
