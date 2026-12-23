/** Closer to the end than this, a stop is the end: a file's stated length can be off. */
const END_WINDOW_MS = 60_000;
/** The last position comes up to a second before the buffer runs out. */
const EMPTY_BUFFER_SECONDS = 2;
/** A stream that stops here again has nothing more to give: the file itself is cut short. */
const SAME_PLACE_MS = 5_000;

/**
 * Whether mpv stopped because the stream was cut off. After about ten seconds
 * without a connection it takes what it has for the whole file, and pauses at
 * that "end" without an error.
 */
export const isStreamLost = ({
  pauseWanted,
  positionMs,
  durationMs,
  cacheSeconds,
}: {
  pauseWanted: boolean;
  positionMs: number;
  durationMs: number;
  cacheSeconds: number;
}): boolean =>
  !pauseWanted &&
  durationMs - positionMs > END_WINDOW_MS &&
  cacheSeconds < EMPTY_BUFFER_SECONDS;

let lastResume: { itemId: string; positionMs: number } | undefined;

/** Whether to pick the stream up again by itself, once for each place it stops. */
export const claimAutoResume = (
  itemId: string,
  positionMs: number,
): boolean => {
  const again =
    lastResume?.itemId === itemId &&
    Math.abs(lastResume.positionMs - positionMs) < SAME_PLACE_MS;
  lastResume = { itemId, positionMs };
  return !again;
};
