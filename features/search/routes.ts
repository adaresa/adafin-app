import type { BrowseMode } from "@/features/manhwa/requests/api";
import type { MediaType } from "@/features/seerr/types";
import type { DiscoverRowKey } from "./discoverRows";

// Spelled with the group so a push from outside the tabs lands in Search.

export const SEARCH_REQUESTS_HREF = "/(auth)/(tabs)/(search)/requests" as const;

export const searchDiscoverHref = (row: DiscoverRowKey, media?: MediaType) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/discover/[row]",
    params: media ? { row, media } : { row },
  }) as const;

/** The server's manhwa to request: a whole browse row, or one genre's. */
export const searchManhwaBrowseHref = (mode: BrowseMode, genre?: string) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/manhwa/browse/[mode]",
    params: genre ? { mode, genre } : { mode },
  }) as const;

// Under the manhwa/ prefix so it never meets series/[id].
export const searchManhwaSeriesHref = (seriesId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/manhwa/series/[seriesId]",
    params: { seriesId },
  }) as const;
