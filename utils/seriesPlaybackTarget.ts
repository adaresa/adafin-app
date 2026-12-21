import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";

/** When an episode was last played, ms since the epoch; 0 without a date. */
export const lastPlayedAt = (episode: BaseItemDto): number =>
  Date.parse(episode.UserData?.LastPlayedDate ?? "") || 0;

/**
 * The episode in progress that was played last: an earlier one can have been
 * left halfway long ago. The first in order when none has a date.
 */
export const resumableEpisode = (
  episodes: readonly BaseItemDto[],
): BaseItemDto | undefined => {
  let latest: BaseItemDto | undefined;
  for (const episode of episodes) {
    if (episode.UserData?.Played) continue;
    if ((episode.UserData?.PlaybackPositionTicks ?? 0) <= 0) continue;
    if (!latest || lastPlayedAt(episode) > lastPlayedAt(latest)) {
      latest = episode;
    }
  }
  return latest;
};

/**
 * Episodes in playback order: a resumable one, else the first unplayed, else
 * the first. Missing and unaired episodes ("Virtual") have nothing to play.
 */
export const getSeriesPlaybackTarget = (
  episodes: readonly BaseItemDto[],
): BaseItemDto | undefined => {
  const playable = episodes.filter(
    (episode) => episode.LocationType !== "Virtual",
  );
  return (
    resumableEpisode(playable) ??
    playable.find((episode) => !episode.UserData?.Played) ??
    playable[0]
  );
};
