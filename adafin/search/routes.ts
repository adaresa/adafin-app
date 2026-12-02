/**
 * Where Search sends people (M13). Spelled with the group so a push from the
 * account sheet, outside the tabs, switches to the Search tab.
 */

/** Your requests, in the Search tab's stack. */
export const SEARCH_REQUESTS_HREF = "/(auth)/(tabs)/(search)/requests" as const;

/**
 * A manhwa series found by Search opens in the Search tab (as Downloads
 * opens its own since M12): `(search)/manhwa/series/[seriesId]` re-exports
 * Read's page, under the `manhwa/` prefix so it never meets `series/[id]`.
 */
export const searchManhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;
