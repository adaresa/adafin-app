// Spelled with the group so a push from outside the tabs lands in Search.

export const SEARCH_REQUESTS_HREF = "/(auth)/(tabs)/(search)/requests" as const;

// Under the manhwa/ prefix so it never meets series/[id].
export const searchManhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;
