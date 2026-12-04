import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";

/** Episodes in playback order: a resumable one, else the first unplayed, else the first. */
export const getSeriesPlaybackTarget = (
  episodes: readonly BaseItemDto[],
): BaseItemDto | undefined =>
  episodes.find(
    (episode) =>
      !episode.UserData?.Played &&
      (episode.UserData?.PlaybackPositionTicks ?? 0) > 0,
  ) ??
  episodes.find((episode) => !episode.UserData?.Played) ??
  episodes[0];
