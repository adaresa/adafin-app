import type { Api } from "@jellyfin/sdk";
import { getUserApi } from "@jellyfin/sdk/lib/utils/api";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef, useState } from "react";
import { apiAtom } from "@/utils/atoms/api";
import { makeIntegrationHeadersReadableWhileLocked } from "@/utils/customHeaders";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import {
  hasLegacyRoutePrefix,
  migrateLegacyServerAddress,
} from "@/utils/jellyfin/legacyServerAddress";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import {
  getAccountCredential,
  makeServerHeadersReadableWhileLocked,
  migrateToMultiAccount,
} from "@/utils/secureCredentials";
import { store } from "@/utils/store";
import { clearTVDiscoverySafely } from "@/utils/tvDiscovery/sync";
import { refreshSavedAccountImage } from "./accountSwitch";
import {
  getServerUrlFromStorage,
  getTokenFromStorage,
  getUserFromStorage,
} from "./storedSession";
import type { SessionEnv } from "./types";

/** The launch: migrations, the stored session checked in the background. Returns whether it is done. */
export function useSessionRestore({
  jellyfin,
  api,
  setApi,
  setUser,
  queryClient,
}: SessionEnv) {
  // Set when the address is replaced under the session: requests in flight
  // went to the old one, so everything is asked for again.
  const refetchAfterAddressChangeRef = useRef(false);
  useEffect(() => {
    if (!refetchAfterAddressChangeRef.current) return;
    refetchAfterAddressChangeRef.current = false;
    void queryClient.invalidateQueries();
  }, [api, queryClient]);

  const [loaded, setLoaded] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);

  useEffect(() => {
    if (initialLoaded) {
      setLoaded(true);
    }
  }, [initialLoaded]);

  useEffect(() => {
    const initializeJellyfin = async () => {
      if (!jellyfin) return;

      try {
        await migrateToMultiAccount();
        // After it: both rewrite the saved servers.
        makeServerHeadersReadableWhileLocked();
        makeIntegrationHeadersReadableWhileLocked();

        const token = getTokenFromStorage();
        const serverUrl = getServerUrlFromStorage();
        const storedUser = getUserFromStorage();

        if (serverUrl && token) {
          // apiAtom already holds this session's Api from module load; an equal
          // replacement restarts everything keyed on it.
          const launchApi = store.get(apiAtom);
          const apiInstance =
            launchApi?.basePath === serverUrl && launchApi.accessToken === token
              ? launchApi
              : createApiWithCustomHeaders(jellyfin, serverUrl, token);
          if (apiInstance !== launchApi) setApi(apiInstance);

          if (storedUser?.Id) {
            setUser(storedUser);
          }

          // Not awaited: the SDK's axios has no timeout, so offline it would
          // hold the splash screen for the OS TCP timeout (75-120s).
          const validateSession = (apiInstance: Api, serverUrl: string) =>
            getUserApi(apiInstance)
              .getCurrentUser()
              .then(async (response) => {
                // Stale after a sign-out or account switch.
                if (getTokenFromStorage() !== token) return;
                setUser(response.data);

                // Only refreshes a saved account: an unsaved session stays unsaved.
                if (storedUser?.Id) {
                  const existingCredential = await getAccountCredential(
                    serverUrl,
                    storedUser.Id,
                  );
                  if (existingCredential) {
                    refreshSavedAccountImage(
                      serverUrl,
                      existingCredential,
                      response.data.PrimaryImageTag,
                    );
                  }
                }
              })
              .catch((e) => {
                // Never the raw error: axios errors carry the Authorization header.
                console.warn(
                  "Background user validation failed:",
                  e?.response?.status ?? e?.message ?? "unknown error",
                );
              });

          if (!hasLegacyRoutePrefix(serverUrl)) {
            validateSession(apiInstance, serverUrl);
          } else {
            // /emby and /mediabrowser answer nothing on Jellyfin 12, so the
            // session moves to the root first, when that is the same server.
            void migrateLegacyServerAddress(serverUrl, {
              expectedServerId: storedUser?.ServerId,
            }).then((movedTo) => {
              // Signed out, or into another account, in the meantime.
              if (
                getTokenFromStorage() !== token ||
                getServerUrlFromStorage() !== serverUrl
              ) {
                return;
              }
              if (!movedTo) {
                validateSession(apiInstance, serverUrl);
                return;
              }

              storage.set("serverUrl", movedTo);
              clearTVDiscoverySafely();
              const movedApi = createApiWithCustomHeaders(
                jellyfin,
                movedTo,
                token,
              );
              // On the home network the app runs on the unchanged local address.
              setApi((current) => {
                if (current?.basePath !== serverUrl) return current;
                refetchAfterAddressChangeRef.current = true;
                return movedApi;
              });
              validateSession(movedApi, movedTo);
            });
          }
        }
      } catch (e) {
        writeErrorLog("Jellyfin startup initialization failed", e);
      } finally {
        setInitialLoaded(true);
      }
    };

    initializeJellyfin();
  }, [jellyfin]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  return loaded;
}
