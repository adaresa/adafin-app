/**
 * Adafin's part of the signed-in session, mounted once by the tabs layout:
 *
 * - refreshes the server's capabilities at sign-in, on a server or account
 *   switch, and on each return to the foreground;
 * - opens the manhwa session in the background when manhwa is offered (the
 *   home screen never waits for it), through the source the capabilities
 *   pick (api 2 needs no exchange; api 1 opens a bridge session), and ends it
 *   when the Jellyfin session ends or changes: sign-out, the 401 that
 *   expires it, an account or server switch. Those all replace `apiAtom`, so no sign-out or
 *   switch code has to call in here. Cached manhwa data is keyed by server
 *   and user, and sign-out clears the whole query cache;
 * - applies the server's request budget;
 * - keeps the reading-progress queue flushing (`useProgressSync`);
 * - runs the offline chapters and keeps them to their account
 *   (`useDownloadsLifecycle`).
 *
 * @returns Whether the Manhwa tab should be shown.
 */
import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { removeManhwaQueries } from "../features/manhwa/api/queryKeys";
import { useDownloadsLifecycle } from "../features/manhwa/downloads/useDownloads";
import { useProgressSync } from "../features/manhwa/progress/useProgressSync";
import {
  manhwaAccessAtom,
  manhwaLimiter,
  manhwaSessionAtom,
  manhwaSourceAtom,
  manhwaTabVisibleAtom,
  recordLastAccessAtom,
} from "../features/manhwa/session/state";
import { refreshCapabilities } from "../utils/capabilities/refresh";

export const useAdaFinSession = (): boolean => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const basePath = api?.basePath;
  const token = api?.accessToken;

  useEffect(() => {
    if (!basePath || !token) return;
    void refreshCapabilities(basePath);
    // Read at the time it runs: the server may have changed since.
    return onAppForeground(() => {
      const current = store.get(apiAtom);
      if (current?.basePath && current.accessToken) {
        void refreshCapabilities(current.basePath);
      }
    });
  }, [basePath, token]);

  const source = useAtomValue(manhwaSourceAtom);
  const sourceKey = source?.key;
  const maxConcurrentRequests = source?.maxConcurrentRequests;

  // A server that moves to another manhwa API has other ids: the cached
  // library and lists of the old one would open chapters it does not have.
  const queryClient = useQueryClient();
  const lastApi = useRef(source?.api);
  useEffect(() => {
    const api = source?.api;
    if (api && lastApi.current && api !== lastApi.current) {
      removeManhwaQueries(queryClient);
    }
    if (api) lastApi.current = api;
  }, [source?.api, queryClient]);

  useEffect(() => {
    if (maxConcurrentRequests) manhwaLimiter.setLimit(maxConcurrentRequests);
  }, [maxConcurrentRequests]);

  useEffect(() => {
    // Read when it runs; `sourceKey` says when the routes changed.
    const current = store.get(manhwaSourceAtom);
    if (!current || !sourceKey || !basePath || !token || !userId) {
      store.set(manhwaSessionAtom, null);
      store.set(manhwaAccessAtom, {
        access: { state: "connecting" },
        generation: 0,
      });
      return;
    }

    const session = current.openSession({
      token: () => token,
      authorization: () => {
        const jellyfin = store.get(apiAtom);
        return jellyfin?.accessToken === token
          ? jellyfin.authorizationHeader
          : undefined;
      },
      limiter: manhwaLimiter,
      gatewayHeaders: (url) => getJellyfinHeadersForUrl(url, basePath),
      onAccess: (access) => {
        if (store.get(manhwaSessionAtom) !== session) return;
        store.set(manhwaAccessAtom, {
          access,
          generation: session.generation,
        });
        store.set(recordLastAccessAtom, {
          serverUrl: basePath,
          userId,
          access,
        });
      },
    });
    store.set(manhwaSessionAtom, session);
    store.set(manhwaAccessAtom, {
      access: { state: "connecting" },
      generation: 0,
    });
    void session.exchange();

    // A refused profile stays refused until the next sign-in; the transient
    // states are worth another try when the user comes back, and when the
    // network does (an offline start leaves the session unavailable, and
    // queued reads and downloads wait for it).
    const retryTransient = () => {
      const { state } = session.access;
      if (state === "unavailable" || state === "denied") {
        void session.exchange();
      }
    };
    const stopForeground = onAppForeground(retryTransient);
    let connected: boolean | null = null;
    const stopNetInfo = NetInfo.addEventListener((network) => {
      const now = network.isConnected === true;
      if (connected === false && now) retryTransient();
      connected = now;
    });

    return () => {
      stopForeground();
      stopNetInfo();
      if (store.get(manhwaSessionAtom) === session) {
        store.set(manhwaSessionAtom, null);
      }
      void session.logout();
    };
  }, [sourceKey, basePath, token, userId]);

  useProgressSync();
  useDownloadsLifecycle();

  return useAtomValue(manhwaTabVisibleAtom);
};
