// Under `manhwa/` so they never share a URL with the video tabs' `series/[id]`.
export const manhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(manhwa)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;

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
