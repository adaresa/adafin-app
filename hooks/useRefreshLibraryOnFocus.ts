import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";

// Keep in sync with the LibraryChanged handler in WebSocketProvider.
const LIBRARY_QUERY_KEYS = [
  ["home"],
  ["library-items"],
  ["nextUp-all"],
  ["nextUp"],
  ["resumeItems"],
];

/**
 * Fallback for the LibraryChanged socket event, for a socket that was down or
 * a screen that was unfocused: refreshes the library queries on focus. Skips
 * the first focus (the mount fetches) and throttles tab switching.
 */
export function useRefreshLibraryOnFocus(throttleMs = 30_000) {
  const queryClient = useNetworkAwareQueryClient();
  const hasFocusedOnce = useRef(false);
  const lastRefreshRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnce.current) {
        hasFocusedOnce.current = true;
        return;
      }

      const now = Date.now();
      if (now - lastRefreshRef.current < throttleMs) {
        return;
      }
      lastRefreshRef.current = now;

      for (const queryKey of LIBRARY_QUERY_KEYS) {
        queryClient.invalidateQueries({
          queryKey,
          // Drawn at random: a refresh would put another film where the user
          // just came back to.
          predicate: (query) => query.queryKey[1] !== "suggestedMovies",
        });
      }
    }, [queryClient, throttleMs]),
  );
}
