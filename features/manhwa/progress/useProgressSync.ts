import NetInfo from "@react-native-community/netinfo";
import { QueryClientContext } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useContext, useEffect } from "react";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { useStaleManhwaListsOnReturn } from "@/features/manhwa/library/freshness";
import { manhwaAccessAtom } from "@/features/manhwa/session/state";
import { onAppForeground } from "@/utils/onAppForeground";
import { registerProgressTask } from "./backgroundTask";
import { flushProgress, onProgressSettled } from "./progressSync";

/**
 * Flushes on a ready session, foreground and reconnect. A read the server did
 * not keep refetches that series' chapters and the library. Mounted once.
 */
export const useProgressSync = () => {
  // Read softly: the tabs layout also renders in specs without a client.
  const queryClient = useContext(QueryClientContext);
  const { access, generation } = useAtomValue(manhwaAccessAtom);
  const ready = access.state === "ready";

  useEffect(() => {
    if (!ready) return;
    void flushProgress();
    void registerProgressTask();
  }, [ready, generation]);

  useEffect(() => {
    const stopForeground = onAppForeground(() => void flushProgress());
    let connected: boolean | null = null;
    const stopNetInfo = NetInfo.addEventListener((state) => {
      const now = state.isConnected === true;
      if (connected === false && now) void flushProgress();
      connected = now;
    });
    return () => {
      stopForeground();
      stopNetInfo();
    };
  }, []);

  useStaleManhwaListsOnReturn(queryClient);

  useEffect(
    () =>
      onProgressSettled((entry, outcome) => {
        if (outcome === "saved" || !queryClient) return;
        void queryClient.invalidateQueries({
          queryKey: manhwaQueryKeys.chapters(
            entry.serverKey,
            entry.userId,
            entry.seriesId,
          ),
        });
        void queryClient.invalidateQueries({
          queryKey: manhwaQueryKeys.library(entry.serverKey, entry.userId),
        });
      }),
    [queryClient],
  );
};
