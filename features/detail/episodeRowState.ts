type QueryState = {
  data: unknown;
  isLoading: boolean;
  errorUpdateCount: number;
};

export type EpisodeRowState = "loading" | "failed" | "ready";

// Stays failed while refetched: query-core puts a refetch of a query with no data back
// to "pending", so the loading flag alone would flip the row on every refetch.
const failedWithNothing = (query: QueryState) =>
  query.data === undefined && query.errorUpdateCount > 0;

/** `awaitingSeason`: a season still being picked, whose episodes are not asked for. */
export function episodeRowState(
  seasons: QueryState,
  episodes: QueryState,
  awaitingSeason = false,
): EpisodeRowState {
  if (failedWithNothing(seasons) || failedWithNothing(episodes)) {
    return "failed";
  }
  // Neither wait is an empty season.
  if (seasons.isLoading || episodes.isLoading || awaitingSeason) {
    return "loading";
  }
  return "ready";
}
