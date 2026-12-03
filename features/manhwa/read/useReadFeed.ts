/**
 * The Read tab's data (M10): the bridge library with the device's newest
 * places applied, and from it the featured hero, Continue reading, New
 * chapters by day and All series. Home's own rules make the rows (`feed.ts`,
 * manhwa only), so the two tabs never disagree about a series.
 */
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  READ_NEW_CHAPTERS_DATED,
  READ_NEW_CHAPTERS_STALE_MS,
} from "@/constants/Manhwa";
import { applyHides } from "@/features/home/continueHides";
import {
  type HeroEntry,
  type HomeEntry,
  mergeContinue,
  mergeNewForYou,
  pickHero,
  type VideoSources,
} from "@/features/home/feed";
import { useContinueHides } from "@/features/home/useContinueHides";
import { type Chapter, fetchChapters } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  groupNewChapters,
  type NewChapterGroup,
  newChaptersAt,
} from "@/features/manhwa/library/newChapters";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
  useManhwaLibrary,
} from "@/features/manhwa/library/queries";
import { useNewestLibrary } from "@/features/manhwa/progress/places";

/** No video on the Read tab: the feed's rules run on manhwa alone. */
const NO_VIDEO: VideoSources = {
  resume: [],
  nextUp: [],
  recentlyPlayed: [],
  latestEpisodes: [],
  latest: [],
  favoriteSeriesIds: new Set(),
};

export interface ReadFeed {
  library: ReturnType<typeof useManhwaLibrary>;
  /** Every series, newest places applied; undefined until the library answers. */
  series: LibrarySeries[] | undefined;
  hero: HeroEntry[];
  continueReading: HomeEntry[];
  newChapters: NewChapterGroup[];
  /** Arrival times are still being looked up for some series. */
  datingNewChapters: boolean;
}

export const useReadFeed = (): ReadFeed => {
  const { session, feature, server, userId, ready } = useManhwaContext();
  // Read is where new chapters show: it polls while in front.
  const library = useManhwaLibrary({ poll: true });
  const series = useNewestLibrary(library.data, { server, userId });
  const { hides } = useContinueHides();

  const rows = useMemo(() => {
    if (!series) {
      return { hero: [], continueReading: [], newForYou: [] as HomeEntry[] };
    }
    const sources = { series };
    const continueReading = applyHides(mergeContinue(NO_VIDEO, sources), hides);
    // New for you's manhwa half: the series with new chapters, the ones you
    // were into most recently first. Its "now" only ages video.
    const newForYou = mergeNewForYou(NO_VIDEO, sources, Date.now());
    return {
      hero: pickHero(newForYou, continueReading),
      continueReading,
      newForYou,
    };
  }, [series, hides]);

  // When the new chapters came: the chapter lists of the series the library
  // gives no time for, the ones most recently read first. Shared with the
  // series pages, which ask the same key.
  const undated = useMemo(
    () =>
      rows.newForYou
        .filter(
          (entry): entry is Extract<HomeEntry, { source: "manhwa" }> =>
            entry.source === "manhwa" && !entry.series.newAt,
        )
        .slice(0, READ_NEW_CHAPTERS_DATED)
        .map((entry) => entry.series.id),
    [rows.newForYou],
  );
  const chapterLists = useQueries({
    queries: undated.map((seriesId) => ({
      queryKey: manhwaQueryKeys.chapters(server, userId, seriesId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchChapters(
          (url) => session!.requestJson(url, { signal }),
          feature!.komgaUrl,
          seriesId,
        ),
      enabled: ready,
      staleTime: READ_NEW_CHAPTERS_STALE_MS,
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
    })),
  });
  const chaptersKey = chapterLists
    .map((query) => query.dataUpdatedAt)
    .join(",");
  const datingNewChapters = chapterLists.some(
    (query) => query.isPending && query.fetchStatus !== "idle",
  );
  const newChapters = useMemo(() => {
    if (!series) return [];
    const byId = new Map<string, Chapter[] | undefined>(
      undated.map((seriesId, index) => [seriesId, chapterLists[index]?.data]),
    );
    return groupNewChapters(
      series,
      (entry) => newChaptersAt(entry, byId.get(entry.id)),
      Date.now(),
    );
  }, [series, undated, chaptersKey]);

  return {
    library,
    series,
    hero: rows.hero,
    continueReading: rows.continueReading,
    newChapters,
    datingNewChapters,
  };
};
