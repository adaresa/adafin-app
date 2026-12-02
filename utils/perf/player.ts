/**
 * The player's first frame, for the performance trace. The native player
 * reports no event for it, and its first progress report can come before it
 * (the duration arriving sends one). Its clock can tell, though: once the
 * position has moved on from where playback began, playback began that much
 * earlier than now, at normal speed.
 */
import { perfTrace } from "./trace";

/**
 * How far the clock must have moved to show it runs, in seconds. The first
 * tick that moved at all is the one to use: a later one carries any stall
 * since the start (a stall measured on the emulator cost a second).
 */
const PLAYED_ENOUGH_S = 0.1;
/** Further than this, the user seeked: no estimate. */
const PLAYED_TOO_FAR_S = 5;

/**
 * When playback began, from the first position reported (`fromS`) and a
 * later one (`toS`) reported at `nowMs`; undefined while the clock has not
 * moved far enough to tell, or moved too far to be playback alone.
 */
export const playbackStartedAt = (
  fromS: number,
  toS: number,
  nowMs: number,
): number | undefined => {
  const played = toS - fromS;
  if (played < PLAYED_ENOUGH_S || played > PLAYED_TOO_FAR_S) return undefined;
  return nowMs - played * 1000;
};

let first: { spanStart: number; positionS: number } | undefined;

/** Every progress report of the native player, while the trace is on. */
export const perfPlayerProgress = (positionS: number) => {
  if (!perfTrace) return;
  const spanStart = perfTrace.spanStart("player.firstFrame");
  if (spanStart === undefined) return;
  if (first?.spanStart !== spanStart) {
    first = { spanStart, positionS };
    perfTrace.step("player.firstFrame", "firstProgress");
    return;
  }
  const playedPast = positionS - first.positionS;
  if (playedPast < 0) {
    // The stream's clock starts afresh (a transcode from the resume point).
    first = { spanStart, positionS };
    return;
  }
  const startedAt = playbackStartedAt(
    first.positionS,
    positionS,
    perfTrace.now(),
  );
  if (startedAt === undefined) {
    // Seeked or jumped: this run tells nothing about the first frame.
    if (playedPast > PLAYED_TOO_FAR_S) perfTrace.cancel("player.firstFrame");
    return;
  }
  first = undefined;
  perfTrace.end("player.firstFrame", {}, startedAt);
};
