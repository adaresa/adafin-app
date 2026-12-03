import NetInfo from "@react-native-community/netinfo";
import { QueryClientContext } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useContext, useEffect } from "react";
import {
  manhwaQueryKeys,
  markManhwaListsStale,
} from "@/features/manhwa/api/queryKeys";
import { manhwaAccessAtom } from "@/features/manhwa/session/state";
import { onAppForeground } from "@/utils/onAppForeground";
import { registerProgressTask } from "./backgroundTask";
import { flushProgress, onProgressSettled } from "./progressSync";

/**
 * Keeps the progress queue moving while signed in (app-v1-spec §2.7):
 * flushes when a bridge session becomes ready, on each return to the
 * foreground and when the network comes back, and registers the background
 * run (`backgroundTask.ts`) once a session has worked. When the server keeps a
 * different read than the one sent (409, 400, 404, 403), that series' chapter
 * list and the library are refetched so the screens show the server's copy.
 * Each return to the foreground also marks every library and chapter list
 * stale, without asking for any: they are fresh for minutes otherwise, and a
 * read on another device happened while the app was away. Mounted once, by
 * `useAdaFinSession`.
 */
export const useProgressSync = () => {
  // Read softly: the tabs layout also renders in specs without a client, and
  // the refresh is the only thing that needs one.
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

  useEffect(() => {
    if (!queryClient) return;
    return onAppForeground(() => void markManhwaListsStale(queryClient));
  }, [queryClient]);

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
