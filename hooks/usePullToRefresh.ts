import { useCallback, useRef, useState } from "react";

/**
 * A refresh control's state for a pull only. A query's own `isRefetching` is
 * also true while the screen refreshes by itself, which would drop the spinner
 * in and move the page under the reader.
 */
export const usePullToRefresh = (refresh: () => Promise<unknown>) => {
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(refresh);
  latest.current = refresh;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await latest.current();
    } finally {
      setRefreshing(false);
    }
  }, []);

  return { refreshing, onRefresh: () => void onRefresh() };
};
