/**
 * The native player reports no first-frame event, and its first progress
 * report can come before the frame; once the position has moved, playback
 * began that much earlier than now.
 */
import { perfTrace } from "./trace";

// Seconds. The first tick that moved is the one to use: a later one carries any stall since.
const PLAYED_ENOUGH_S = 0.1;
/** Further than this, the user seeked: no estimate. */
const PLAYED_TOO_FAR_S = 5;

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
    if (playedPast > PLAYED_TOO_FAR_S) perfTrace.cancel("player.firstFrame");
    return;
  }
  first = undefined;
  perfTrace.end("player.firstFrame", {}, startedAt);
};
