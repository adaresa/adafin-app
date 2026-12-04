import type { MediaStream } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * `ReferenceFrameRate` is the server's pick, avoiding an unrealistic average;
 * the average is the fallback. Zero means unknown.
 */
export const getStreamFrameRate = (
  stream:
    | Pick<MediaStream, "ReferenceFrameRate" | "AverageFrameRate">
    | null
    | undefined,
): number | undefined => {
  const frameRate = stream?.ReferenceFrameRate ?? stream?.AverageFrameRate;
  return frameRate != null && frameRate > 0 ? frameRate : undefined;
};
