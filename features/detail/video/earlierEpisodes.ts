import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * The unwatched episodes before this one. Specials stand apart: an episode
 * leaves them out, and a special counts only other specials. Missing and
 * unaired episodes have no file to mark.
 */
export const earlierUnwatched = (
  episode: BaseItemDto,
  allEpisodes: readonly BaseItemDto[] | undefined,
): BaseItemDto[] => {
  const season = episode.ParentIndexNumber;
  const number = episode.IndexNumber;
  if (season == null || number == null) return [];
  return (allEpisodes ?? []).filter((other) => {
    if (other.LocationType === "Virtual" || other.UserData?.Played) {
      return false;
    }
    const otherSeason = other.ParentIndexNumber;
    if (otherSeason == null || other.IndexNumber == null) return false;
    if (otherSeason === season) return other.IndexNumber < number;
    return otherSeason !== 0 && otherSeason < season;
  });
};
