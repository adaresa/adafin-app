import type { DehydrateOptions } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";
import {
  MAX_PERSISTED_PAGES,
  PERSISTED_QUERY_FAMILIES,
  UNTRIMMED_INFINITE_FAMILIES,
} from "@/constants/QueryPersistence";

const families = new Set(PERSISTED_QUERY_FAMILIES);
const untrimmedFamilies = new Set(UNTRIMMED_INFINITE_FAMILIES);

// serializeData gets the data, not the query, so shouldDehydrateQuery marks the untrimmed.
const untrimmedData = new WeakSet<object>();

const isInfiniteData = (
  data: unknown,
): data is { pages: unknown[]; pageParams: unknown[] } =>
  typeof data === "object" &&
  data !== null &&
  Array.isArray((data as { pages?: unknown }).pages) &&
  Array.isArray((data as { pageParams?: unknown }).pageParams);

/** A save snapshots the whole cache, so a rejected query leaves disk at the next save. */
export const queryDehydrateOptions: DehydrateOptions = {
  // gcTime 0 is how a query keeps itself off disk, and must stay excluded.
  shouldDehydrateQuery: (query) => {
    const persisted =
      query.state.status === "success" &&
      query.options.gcTime !== 0 &&
      families.has(String(query.queryKey[0]));
    const data: unknown = query.state.data;
    if (
      persisted &&
      typeof data === "object" &&
      data !== null &&
      untrimmedFamilies.has(String(query.queryKey[0]))
    ) {
      untrimmedData.add(data);
    }
    return persisted;
  },
  // Runs on the copy being written, never on the query in memory.
  serializeData: (data) =>
    isInfiniteData(data) && !untrimmedData.has(data)
      ? {
          ...data,
          pages: data.pages.slice(0, MAX_PERSISTED_PAGES),
          pageParams: data.pageParams.slice(0, MAX_PERSISTED_PAGES),
        }
      : data,
  // A restored mutation has no mutationFn (no setMutationDefaults), so resuming it
  // throws. withoutPersistedMutations drops them on restore too; change both together.
  shouldDehydrateMutation: () => false,
};

/** Drops mutations from a restored cache, which an older build may have written. */
export const withoutPersistedMutations = (persister: Persister): Persister => ({
  // Not spread: that would lose methods on the persister's prototype.
  persistClient: (persisted) => persister.persistClient(persisted),
  removeClient: () => persister.removeClient(),
  restoreClient: async () => {
    const persisted = await persister.restoreClient();
    if (!persisted) return persisted;
    return {
      ...persisted,
      clientState: { ...persisted.clientState, mutations: [] },
    };
  },
});

/**
 * Skips a save identical to the last: the persister saves on every cache event, even
 * of queries it never writes (an admin's 5 s sessions poll).
 */
export const withoutRedundantSaves = (persister: Persister): Persister => {
  let lastWritten: string | undefined;
  return {
    persistClient: (persisted) => {
      const written = persisted.clientState.queries
        .map(
          // Two setQueryData writes in one millisecond share dataUpdatedAt.
          ({ queryHash, state }) =>
            `${queryHash}@${state.dataUpdatedAt}.${state.dataUpdateCount}${state.isInvalidated ? "!" : ""}`,
        )
        .join("|");
      if (written === lastWritten) return;
      lastWritten = written;
      return persister.persistClient(persisted);
    },
    restoreClient: () => persister.restoreClient(),
    removeClient: () => {
      lastWritten = undefined;
      return persister.removeClient();
    },
  };
};
