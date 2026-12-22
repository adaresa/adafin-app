// Where a downloaded title opens: inside the Downloads tab, offline.
import type { Href } from "expo-router";
import type { StoredTitle } from "./model";

const downloadsManhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(saved)/manhwa/series/[seriesId]",
    params: { seriesId, offline: "true" },
  }) as const;

export const downloadsTitleHref = (title: StoredTitle): Href => {
  switch (title.kind) {
    case "manhwa":
      return downloadsManhwaSeriesHref(title.titleId);
    case "show":
      // The shared navigation does not carry the offline param.
      return {
        pathname: "/series/[id]",
        params: { id: title.titleId, offline: "true" },
      };
    case "music":
      return {
        pathname: "/(auth)/(tabs)/(saved)/music/downloaded/[titleId]",
        params: { titleId: title.titleId },
      };
    default:
      return {
        pathname: "/items/page",
        params: { id: title.titleId, offline: "true" },
      };
  }
};
