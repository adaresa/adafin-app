// Untrusted native payloads: a NaN would become 0 ticks, an Infinity would reach the server.
export function resolveFinalPositionMs(
  trackedMs: number,
  finalPositionSec: number | undefined,
): number {
  const tracked = Number.isFinite(trackedMs) ? Math.max(0, trackedMs) : 0;
  // The undefined arm narrows the type; Number.isFinite is not a type guard.
  if (finalPositionSec === undefined || !Number.isFinite(finalPositionSec)) {
    return tracked;
  }
  return Math.max(tracked, finalPositionSec * 1000);
}
