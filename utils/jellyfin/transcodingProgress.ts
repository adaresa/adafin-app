import type {
  SessionInfoDto,
  TranscodingInfo,
} from "@jellyfin/sdk/lib/generated-client";

/** What the stats overlay prints about a running transcode, formatted. */
export type TranscodingProgress = {
  percent?: string;
  fps?: string;
  hardware?: string;
};

/** A device can hold a stale session too, so the one that transcodes wins. */
export const pickTranscodingInfo = (
  sessions: unknown,
): TranscodingInfo | null => {
  // A reverse proxy can answer with a non-array body.
  if (!Array.isArray(sessions)) return null;
  const session = (sessions as SessionInfoDto[]).find(
    (s) => s?.TranscodingInfo,
  );
  return session?.TranscodingInfo ?? null;
};

export const describeTranscodingProgress = (
  info: TranscodingInfo | null | undefined,
): TranscodingProgress | null => {
  if (!info) return null;

  const progress: TranscodingProgress = {};
  // 0 is a real answer: started, nothing done.
  if (typeof info.CompletionPercentage === "number") {
    progress.percent = info.CompletionPercentage.toFixed(1);
  }
  // No speed when only the audio is transcoded.
  if (!info.IsVideoDirect) {
    if (info.Framerate) progress.fps = Math.round(info.Framerate).toString();
    // The server tells non-admins "none" whatever it uses.
    if (
      info.HardwareAccelerationType &&
      info.HardwareAccelerationType !== "none"
    ) {
      progress.hardware = info.HardwareAccelerationType;
    }
  }

  return Object.keys(progress).length > 0 ? progress : null;
};
