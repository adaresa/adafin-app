// The Read tab's rows come from Home's own rules (`feed.ts`, manhwa only), so
// the two tabs never disagree about a series.
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  READ_NEW_CHAPTERS_DATED,
  READ_NEW_CHAPTERS_STALE_MS,
} from "@/constants/Manhwa";
import { applyHides } from "@/features/home/continueHides";
import {
  continueUnder,
  type HeroEntry,
  type HomeEntry,
  mergeContinue,
  mergeNewForYou,
  pickHero,
  titlesInSight,
  type VideoSources,
} from "@/features/home/feed";
import { useContinueHides } from "@/features/home/useContinueHides";
import type { Chapter } from "@/features/manhwa/api/chapters";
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
  /** Newest places applied. */
  series: LibrarySeries[] | undefined;
  hero: HeroEntry[];
  continueReading: HomeEntry[];
  newChapters: NewChapterGroup[];
  /** Series whose new chapters the page already shows above New chapters. */
  newInSight: ReadonlySet<string>;
  datingNewChapters: boolean;
}

export const useReadFeed = (): ReadFeed => {
  const { session, source, server, userId, ready } = useManhwaContext();
  const library = useManhwaLibrary({ poll: true });
  const series = useNewestLibrary(library.data, { server, userId });
  const { hides } = useContinueHides();

  const rows = useMemo(() => {
    if (!series) {
      return {
        hero: [],
        continueReading: [],
        newForYou: [] as HomeEntry[],
        newInSight: new Set<string>(),
      };
    }
    const sources = { series };
    const all = applyHides(mergeContinue(NO_VIDEO, sources), hides);
    // Its "now" only ages video.
    const newForYou = mergeNewForYou(NO_VIDEO, sources, Date.now());
    // One page: New chapters, right below, lists the rest of what is new.
    const hero = pickHero(newForYou, all, 1);
    const continueReading = continueUnder(hero, all, newForYou);
    const inSight = titlesInSight(hero, continueReading);
    return {
      hero,
      continueReading,
      newForYou,
      newInSight: new Set(
        newForYou.flatMap((entry) =>
          entry.source === "manhwa" && inSight.has(entry.titleKey)
            ? [entry.series.id]
            : [],
        ),
      ),
    };
  }, [series, hides]);

  // Series the library gives no arrival time for are dated from their chapter
  // lists (the series pages' own query key).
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
        source!.fetchChapters(session!, seriesId, signal),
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
    newInSight: rows.newInSight,
    datingNewChapters,
  };
};
