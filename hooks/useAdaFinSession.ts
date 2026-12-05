/**
 * Adafin's part of the signed-in session, mounted once by the tabs layout:
 * refreshes the server's capabilities (sign-in, switch, foreground); opens the
 * manhwa session in the background and ends it when `apiAtom` changes (sign
 * out, the expiring 401, a switch); applies the request budget; keeps reading
 * progress flushing; runs the offline chapters. Returns whether the Manhwa tab
 * shows.
 */
import NetInfo from "@react-native-community/netinfo";
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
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

    // A refused profile stays refused until the next sign-in; transient states
    // retry on foreground and on network return.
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
