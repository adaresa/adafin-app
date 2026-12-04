import type {
  InvalidateOptions,
  InvalidateQueryFilters,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { invalidateQueriesWhenOnline } from "@/utils/query/networkAwareInvalidate";

type NetworkAwareQueryClient = QueryClient & {
  forceInvalidateQueries: QueryClient["invalidateQueries"];
};

/**
 * useQueryClient whose invalidateQueries runs only online, keeping the offline
 * cache; forceInvalidateQueries always does.
 */
export function useNetworkAwareQueryClient(): NetworkAwareQueryClient {
  const queryClient = useQueryClient();

  const networkAwareInvalidate = useCallback(
    <TTaggedQueryKey extends QueryKey = QueryKey>(
      filters?: InvalidateQueryFilters<TTaggedQueryKey>,
      options?: InvalidateOptions,
    ): Promise<void> => {
      if (!filters) {
        return Promise.resolve();
      }
      return invalidateQueriesWhenOnline(queryClient, filters, options);
    },
    [queryClient],
  );

  return useMemo(() => {
    // A Proxy, not Object.create: QueryClient's private (#) fields only work
    // on the instance itself.
    const forceInvalidate = queryClient.invalidateQueries.bind(queryClient);

    return new Proxy(queryClient, {
      get(target, prop) {
        if (prop === "invalidateQueries") {
          return networkAwareInvalidate;
        }
        if (prop === "forceInvalidateQueries") {
          return forceInvalidate;
        }
        const value = Reflect.get(target, prop, target);
        if (typeof value === "function") {
          return value.bind(target);
        }
        return value;
      },
    }) as NetworkAwareQueryClient;
  }, [queryClient, networkAwareInvalidate]);
}
