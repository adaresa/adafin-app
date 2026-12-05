import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import {
  DOWNLOAD_BITS_PER_BYTE,
  DOWNLOAD_SIZE_OVERHEAD,
  DOWNLOAD_TICKS_PER_SECOND,
} from "@/constants/Downloads";

/** Bytes for a bitrate in bits per second, plus container and metadata overhead. */
function estimateDownloadSize(
  bitrateValue: number,
  runTimeTicks?: number | null,
): number | undefined {
  if (!runTimeTicks || runTimeTicks <= 0) return undefined;

  const durationSeconds = runTimeTicks / DOWNLOAD_TICKS_PER_SECOND;

  const estimatedBytes =
    ((bitrateValue * durationSeconds) / DOWNLOAD_BITS_PER_BYTE) *
    DOWNLOAD_SIZE_OVERHEAD;

  return Math.floor(estimatedBytes);
}

/**
 * A transcode's response has no Content-Length. The server never encodes above
 * the source's bitrate, and "Max" sets none, so the lower of the two is used.
 */
export function estimateTranscodeSize(
  maxBitrate: number | undefined,
  sourceBitrate: number | null | undefined,
  runTimeTicks?: number | null,
): number | undefined {
  const bitrates = [maxBitrate, sourceBitrate].filter(
    (b): b is number => !!b && b > 0,
  );
  if (bitrates.length === 0) return undefined;
  return estimateDownloadSize(Math.min(...bitrates), runTimeTicks);
}

/** Direct downloads report their real length; do not seed an estimated total. */
export function estimateDownloadActivitySize(
  mediaSource: Pick<MediaSourceInfo, "TranscodingUrl" | "Bitrate">,
  maxBitrate: number | undefined,
  runTimeTicks?: number | null,
): number | undefined {
  if (!mediaSource.TranscodingUrl) return undefined;
  return estimateTranscodeSize(maxBitrate, mediaSource.Bitrate, runTimeTicks);
}
