import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { PullRefreshControl } from "@/modules/pull-refresh";

/**
 * A detail page's pull to refresh: fetches the page's own queries again, each
 * key a prefix. Undefined offline, where the page is built from the downloads.
 */
export function useDetailRefresh(keys: readonly QueryKey[], offline: boolean) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  if (offline) return undefined;
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all(
        keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <PullRefreshControl
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      tintColor={tide.text}
      colors={[tide.text]}
      // The hero draws under the status bar itself.
      progressViewOffset={insets.top}
    />
  );
}
