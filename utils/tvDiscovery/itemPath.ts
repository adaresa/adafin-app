const HOME = "/(auth)/(tabs)/(home)";

const SEASON_INDEX = /^\d+$/;

/**
 * Reads the `adafin://topshelf/item` link `payload.ts` builds. Anyone can write a deep
 * link and the router decodes it, so each value is encoded again to stay a value.
 */
export function getTopShelfItemPath({
  id,
  type,
  seriesId,
  seasonIndex,
}: {
  id: string;
  type?: string;
  seriesId?: string;
  seasonIndex?: string;
}): string {
  if (type === "Series") {
    return `${HOME}/series/${encodeURIComponent(id)}`;
  }

  // As a season card (getItemNavigation): the series page on that season.
  if (type === "Season" && seriesId) {
    const season =
      seasonIndex && SEASON_INDEX.test(seasonIndex)
        ? `?seasonIndex=${seasonIndex}`
        : "";
    return `${HOME}/series/${encodeURIComponent(seriesId)}${season}`;
  }

  return `${HOME}/items/page?id=${encodeURIComponent(id)}`;
}
