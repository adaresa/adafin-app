/**
 * Routes of the Manhwa tab. They sit under `manhwa/` inside the `(manhwa)`
 * group so they never share a URL with the video tabs' `series/[id]`.
 */
export const manhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(manhwa)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;

export const manhwaChapterHref = (
  seriesId: string,
  bookId: string,
  page?: number,
) =>
  ({
    pathname: "/(auth)/(tabs)/(manhwa)/manhwa/chapter/[bookId]",
    params: {
      bookId,
      seriesId,
      ...(page ? { page: String(page) } : {}),
    },
  }) as const;
