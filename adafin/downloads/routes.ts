/**
 * Where a downloaded title opens: inside the Downloads tab, offline, as the
 * videos have since M8 (`(saved)` re-exports the shared `items/page` and
 * `series/[id]`, and the manhwa series page since M12).
 */
import type { Href } from "expo-router";
import type { StoredTitle } from "./model";

export const downloadsManhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(saved)/manhwa/series/[seriesId]",
    params: { seriesId, offline: "true" },
  }) as const;

export const downloadsTitleHref = (title: StoredTitle): Href => {
  switch (title.kind) {
    case "manhwa":
      return downloadsManhwaSeriesHref(title.titleId);
    case "show":
      // The series page has to be told it is offline; the shared navigation
      // does not carry that param (upstream's Downloads did the same).
      return {
        pathname: "/series/[id]",
        params: { id: title.titleId, offline: "true" },
      };
    default:
      return {
        pathname: "/items/page",
        params: { id: title.titleId, offline: "true" },
      };
  }
};
