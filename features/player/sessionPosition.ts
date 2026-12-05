import { msToTicks, ticksToSeconds } from "@/utils/time";

// A first MPV tick can carry a 0 that, reported, clears the resume point.
export function isPlaceholderTick(
  positionSec: number,
  startTicks: number,
  hasLivePosition: boolean,
): boolean {
  if (hasLivePosition) return false;
  // Not `=== 0`: a NaN from the native event would become 0 ticks.
  return startTicks > 0 && !(positionSec > 0);
}

// A report at 0 makes the server clear the item's resume point.
export function resolveSessionPositionTicks(session: {
  hasLivePosition: boolean;
  positionMs: number;
  startTicks: number;
}): number {
  return session.hasLivePosition
    ? msToTicks(session.positionMs)
    : session.startTicks;
}

// Not parseInt, so "1200invalid" falls back.
export function resolveStartTicks(
  playbackPosition: string | undefined,
  resumeTicks: number | null | undefined,
): number {
  const raw = playbackPosition?.trim();
  const fromUrl = raw ? Number(raw) : Number.NaN;
  return Number.isInteger(fromUrl) && fromUrl >= 0
    ? fromUrl
    : (resumeTicks ?? 0);
}

// Seeking to the start MPV already has restarts the demuxer (~0.6 s on Android).
export function needsResumeSeek(
  resumeTicks: number,
  sourceStartSec: number | undefined,
): boolean {
  if (!(resumeTicks > 0)) return false;
  if (sourceStartSec === undefined) return true;
  return ticksToSeconds(resumeTicks) !== sourceStartSec;
}
