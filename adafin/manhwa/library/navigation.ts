/**
 * Routes of the Manhwa tab. They sit under `manhwa/` inside the `(manhwa)`
 * group so they never share a URL with the video tabs' `series/[id]`. The
 * reader is full screen, above the tabs, as the video player is.
 */
export const manhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(manhwa)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;

export const manhwaDownloadsHref = {
  pathname: "/(auth)/(tabs)/(manhwa)/manhwa/downloads",
} as const;

export const manhwaReaderHref = (
  seriesId: string,
  bookId: string,
  page?: number,
) =>
  ({
    pathname: "/(auth)/manhwa-reader/[bookId]",
    params: {
      bookId,
      seriesId,
      ...(page ? { page: String(page) } : {}),
    },
  }) as const;
