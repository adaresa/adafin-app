import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client";

export type PlayMethod = "DirectPlay" | "DirectStream" | "Transcode";

/** Shared by the server reports and the info overlay, so the two agree. */
export function getPlayMethod(
  source: { url?: string | null; mediaSource?: MediaSourceInfo | null },
  offline: boolean,
): PlayMethod {
  if (offline) return "DirectPlay";
  const url = source.url ?? "";
  if (url.includes("m3u8") || source.mediaSource?.TranscodingUrl) {
    return "Transcode";
  }
  if (url.includes("/Videos/") && url.includes("/stream")) {
    return "DirectStream";
  }
  return "DirectPlay";
}

export function parseTranscodeReasons(
  transcodingUrl: string | null | undefined,
): string[] {
  if (!transcodingUrl) return [];

  try {
    const url = new URL(transcodingUrl, "http://localhost");
    const reasons = url.searchParams.get("TranscodeReasons");
    if (reasons) {
      return reasons.split(",").filter(Boolean);
    }
  } catch {
    const match = transcodingUrl.match(/TranscodeReasons=([^&]+)/);
    if (match) {
      return match[1].split(",").filter(Boolean);
    }
  }
  return [];
}
