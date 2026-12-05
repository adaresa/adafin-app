import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/** `seasonIndexAtom`: the season's index number, or its name when it has none. */
export type RememberedSeason = number | string | null | undefined;

const isRemembered = (season: BaseItemDto, remembered: RememberedSeason) =>
  season.IndexNumber === remembered ||
  season.Name === remembered ||
  season.Name === String(remembered);

/** Nothing remembered matches nothing, or a season with no name or number would match. */
export const findRememberedSeason = <S extends BaseItemDto>(
  seasons: S[] | undefined,
  remembered: RememberedSeason,
): S | undefined => {
  if (remembered === undefined || remembered === null) return undefined;
  return seasons?.find((season) => isRemembered(season, remembered));
};

/**
 * The season to show when the remembered one is gone (offline, its last download
 * deleted): the next one up, else the last; a remembered name falls back to the first.
 * Undefined when nothing has to change.
 */
export const replacementSeason = (
  seasons: BaseItemDto[] | undefined,
  remembered: RememberedSeason,
): number | string | undefined => {
  if (remembered === undefined || remembered === null) return undefined;
  if (!seasons?.length) return undefined;
  if (seasons.some((season) => isRemembered(season, remembered))) {
    return undefined;
  }

  let replacement: BaseItemDto | undefined;
  if (typeof remembered === "number") {
    const numbered = seasons
      .filter((season) => typeof season.IndexNumber === "number")
      .sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
    replacement =
      numbered.find((season) => (season.IndexNumber ?? 0) > remembered) ??
      numbered.at(-1);
  }
  replacement ??= seasons[0];

  return replacement.IndexNumber ?? replacement.Name ?? undefined;
};
