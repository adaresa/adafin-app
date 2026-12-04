import { msToTicks, ticksToSeconds } from "@/utils/time";

/**
 * Whether an MPV tick precedes any reached position: a first tick can carry a 0
 * cache, which would be reported and clear the resume point. Only a 0 on a
 * session that starts later is dropped; a user seek counts as live.
 */
export function isPlaceholderTick(
  positionSec: number,
  startTicks: number,
  hasLivePosition: boolean,
): boolean {
  if (hasLivePosition) return false;
  // Not `=== 0`: a NaN from the native event would become 0 ticks.
  return startTicks > 0 && !(positionSec > 0);
}

/**
 * Report position in ticks: the start position until MPV reports one, since a
 * report at 0 makes the server clear the item's resume point.
 */
export function resolveSessionPositionTicks(session: {
  hasLivePosition: boolean;
  positionMs: number;
  startTicks: number;
}): number {
  return session.hasLivePosition
    ? msToTicks(session.positionMs)
    : session.startTicks;
}

/**
 * Start ticks: the route's playbackPosition (rewritten during playback), else
 * the resume point. Parsed whole, not by parseInt, so "1200invalid" falls back.
 */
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

/**
 * Whether a resume still needs a seek: seeking to the start MPV already has
 * only restarts the demuxer (~0.6 s first-frame delay on Android).
 */
export function needsResumeSeek(
  resumeTicks: number,
  sourceStartSec: number | undefined,
): boolean {
  if (!(resumeTicks > 0)) return false;
  if (sourceStartSec === undefined) return true;
  return ticksToSeconds(resumeTicks) !== sourceStartSec;
}
