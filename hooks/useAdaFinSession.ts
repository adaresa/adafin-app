/**
 * Adafin's part of the signed-in session, mounted once by the tabs layout:
 *
 * - refreshes the server's capabilities at sign-in, on a server or account
 *   switch, and on each return to the foreground;
 * - opens the manhwa session in the background when manhwa is offered (the
 *   home screen never waits for it), and ends it on the bridge when the
 *   Jellyfin session ends or changes: sign-out, the 401 that expires it, an
 *   account or server switch. Those all replace `apiAtom`, so no sign-out or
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
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { useDownloadsLifecycle } from "../features/manhwa/downloads/useDownloads";
import { useProgressSync } from "../features/manhwa/progress/useProgressSync";
import { ManhwaSession } from "../features/manhwa/session/ManhwaSession";
import {
  manhwaAccessAtom,
  manhwaFeatureAtom,
  manhwaLimiter,
  manhwaSessionAtom,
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

  const feature = useAtomValue(manhwaFeatureAtom);
  const exchangeUrl = feature?.exchangeUrl;
  const maxConcurrentRequests = feature?.maxConcurrentRequests;

  useEffect(() => {
    if (maxConcurrentRequests) manhwaLimiter.setLimit(maxConcurrentRequests);
  }, [maxConcurrentRequests]);

  useEffect(() => {
    if (!exchangeUrl || !basePath || !token || !userId) {
      store.set(manhwaSessionAtom, null);
      store.set(manhwaAccessAtom, {
        access: { state: "connecting" },
        generation: 0,
      });
      return;
    }

    const session = new ManhwaSession({
      exchangeUrl,
      token: () => token,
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
  }, [exchangeUrl, basePath, token, userId]);

  useProgressSync();
  useDownloadsLifecycle();

  return useAtomValue(manhwaTabVisibleAtom);
};
