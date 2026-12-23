import type { BitrateRequest } from "@/utils/bitrate";

/** Tracks the viewer picked by hand, and not the page's defaults. */
export interface PickedTracks {
  audio?: boolean;
  subtitle?: boolean;
}

export interface PlayRequest {
  itemId: string;
  audioIndex?: number;
  subtitleIndex?: number;
  mediaSourceId?: string;
  bitrateValue?: BitrateRequest;
  offline: boolean;
  playbackPositionTicks?: number;
  /** The only tracks another device is told of: the rest it picks as it always does. */
  picked?: PickedTracks;
}

// An empty position resumes; a 0 starts from the top and its stop report clears the resume point.
export const toDirectPlayerQuery = (req: PlayRequest): string => {
  const queryParams = new URLSearchParams({
    itemId: req.itemId,
    audioIndex: req.audioIndex?.toString() ?? "",
    subtitleIndex: req.subtitleIndex?.toString() ?? "",
    mediaSourceId: req.mediaSourceId ?? "",
    bitrateValue: req.bitrateValue?.toString() ?? "",
    playbackPosition: req.playbackPositionTicks?.toString() ?? "",
    offline: req.offline ? "true" : "false",
  });
  return queryParams.toString();
};
