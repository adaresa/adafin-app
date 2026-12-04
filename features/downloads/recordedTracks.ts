export interface DownloadedTrackIndexes {
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  isTranscoded?: boolean;
}

/** Old records hold 0 for both as a placeholder and lack isTranscoded: those name none. */
export const recordedTracks = (
  downloaded: DownloadedTrackIndexes | null | undefined,
): DownloadedTrackIndexes | undefined =>
  downloaded?.isTranscoded === undefined ? undefined : downloaded;
