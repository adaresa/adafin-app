import {
  type InvalidateOptions,
  type InvalidateQueryFilters,
  onlineManager,
  type QueryClient,
} from "@tanstack/react-query";

/** Skipped offline, to keep the cached data. */
export function invalidateQueriesWhenOnline(
  queryClient: QueryClient,
  filters: InvalidateQueryFilters,
  options?: InvalidateOptions,
): Promise<void> {
  if (!onlineManager.isOnline()) {
    return Promise.resolve();
  }
  return queryClient.invalidateQueries(filters, options);
}
