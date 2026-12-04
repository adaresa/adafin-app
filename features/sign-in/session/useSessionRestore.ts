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

/**
 * The launch: storage migrations, the stored session checked in the
 * background, a legacy address moved to its root, and the splash screen hidden
 * once that has started. Returns whether the launch is done.
 */
export function useSessionRestore({
  jellyfin,
  api,
  setApi,
  setUser,
  queryClient,
}: SessionEnv) {
  // Set when the session's address is replaced under it: requests in flight
  // went to the old one, so once every screen rendered with the new api (their
  // effects run before this one) what is on screen is asked for again.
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
          // apiAtom already holds an Api for the stored session, made at module
          // load; an equal replacement restarted everything keyed on it (the
          // WebSocket, its capabilities post, the session-expiry interceptor).
          const launchApi = store.get(apiAtom);
          const apiInstance =
            launchApi?.basePath === serverUrl && launchApi.accessToken === token
              ? launchApi
              : createApiWithCustomHeaders(jellyfin, serverUrl, token);
          if (apiInstance !== launchApi) setApi(apiInstance);

          if (storedUser?.Id) {
            setUser(storedUser);
          }

          // Not awaited: the SDK's axios has no timeout, so offline this hangs
          // for the OS TCP timeout (75-120s) and holds the splash screen. The
          // stored user is enough to render.
          const validateSession = (apiInstance: Api, serverUrl: string) =>
            getUserApi(apiInstance)
              .getCurrentUser()
              .then(async (response) => {
                // Resolved after a sign-out or account switch: stale, dropped.
                if (getTokenFromStorage() !== token) return;
                setUser(response.data);

                // A session the user did not save stays unsaved: saving it here
                // listed it unprotected and kept its token past the sign-out.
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
                // Expected (offline, or a rejected token the UI handles). Never
                // the raw error: axios errors carry the Authorization header.
                console.warn(
                  "Background user validation failed:",
                  e?.response?.status ?? e?.message ?? "unknown error",
                );
              });

          if (!hasLegacyRoutePrefix(serverUrl)) {
            validateSession(apiInstance, serverUrl);
          } else {
            // An address under /emby or /mediabrowser answers nothing on
            // Jellyfin 12, so the session moves to the root when that is the
            // same server. Before the validation, which would list the saved
            // account again under the old address. Not awaited either.
            void migrateLegacyServerAddress(serverUrl, {
              // What proves the root is this server, not another on the host.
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
              // What the TV home screen was handed points at the old address.
              clearTVDiscoverySafely();
              const movedApi = createApiWithCustomHeaders(
                jellyfin,
                movedTo,
                token,
              );
              // On the home network the app runs on the local address, which
              // did not change; ServerUrlProvider reads the remote one from
              // storage.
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
        // Otherwise a launch dropped signed out with no trace in crash reports.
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
