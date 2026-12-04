import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

// With none remembered: the one asked for (a season link, Play's episode) if the show
// has it, else season 1, else the specials, else the first. SeasonDropdown's rule.
export const pickInitialSeason = (
  seasons: readonly BaseItemDto[],
  wanted?: number,
): BaseItemDto | undefined => {
  if (seasons.length === 0) return undefined;
  if (wanted !== undefined) {
    const asked = seasons.find((season) => season.IndexNumber === wanted);
    if (asked) return asked;
  }
  return (
    seasons.find((season) => season.IndexNumber === 1) ??
    seasons.find((season) => season.IndexNumber === 0) ??
    seasons[0]
  );
};

/** What the page remembers for a season: its number, or its name. */
export const rememberedValue = (
  season: BaseItemDto,
): number | string | undefined =>
  season.IndexNumber ?? season.Name ?? undefined;

/** Seasons in their order on the server, numbered ones by number. */
export const sortSeasons = (seasons: readonly BaseItemDto[]): BaseItemDto[] =>
  [...seasons].sort(
    (a, b) =>
      (a.IndexNumber ?? Number.MAX_SAFE_INTEGER) -
      (b.IndexNumber ?? Number.MAX_SAFE_INTEGER),
  );

// In progress first, then Next Up, then getSeriesPlaybackTarget. The episode comes
// from the show's list, which carries the media sources Play needs.
export const showPlayTarget = (
  episodes: readonly BaseItemDto[],
  nextUpId: string | null | undefined,
  fallback: (episodes: readonly BaseItemDto[]) => BaseItemDto | undefined,
): BaseItemDto | undefined =>
  episodes.find(
    (episode) =>
      !episode.UserData?.Played &&
      (episode.UserData?.PlaybackPositionTicks ?? 0) > 0,
  ) ??
  (nextUpId
    ? episodes.find((episode) => episode.Id === nextUpId)
    : undefined) ??
  fallback(episodes);
