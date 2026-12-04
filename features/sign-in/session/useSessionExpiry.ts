import { useCallback, useEffect, useRef } from "react";
import { userAtom } from "@/utils/atoms/api";
import type { useSettings } from "@/utils/atoms/settings";
import { endsSession } from "@/utils/jellyfin/sessionExpiry";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { deleteSeerrPassword } from "@/utils/seerrPassword";
import { store } from "@/utils/store";
import { clearTVDiscoverySafely } from "@/utils/tvDiscovery/sync";
import { logSeerrClearFailure } from "./signInErrors";
import type { SessionEnv } from "./types";

/**
 * The teardown shared by sign-out and a revoked token, so the two cannot drift
 * (an expiry that kept plugin or Seerr state would hand it to the next user),
 * and the interceptor that runs it on the first 401 of an authenticated api.
 * Saved credentials stay, for a quick sign-in again.
 */
export function useSessionExpiry(
  { api, setApi, setUser, queryClient }: SessionEnv,
  setPluginSettings: ReturnType<typeof useSettings>["setPluginSettings"],
  clearAllSeerrData: () => Promise<void>,
) {
  const sessionExpiredRef = useRef(false);

  const clearSessionState = useCallback(async () => {
    // Read before the wipe: the Seerr password is filed under both.
    const jellyfinUrl = storage.getString("serverUrl");
    const jellyfinUserId = store.get(userAtom)?.Id;

    // Synchronous teardown first, so a late Seerr cleanup (the user may be
    // signing in again) finds the session already gone.
    storage.remove("token");
    storage.remove("user");
    storage.remove("REACT_QUERY_OFFLINE_CACHE");
    clearTVDiscoverySafely();
    setUser(null);
    setApi(null);
    setPluginSettings(undefined);
    queryClient.clear();

    if (jellyfinUrl && jellyfinUserId) {
      await deleteSeerrPassword(jellyfinUrl, jellyfinUserId).catch((e) =>
        writeErrorLog(`Failed to clear Seerr password: ${e}`),
      );
    }

    try {
      await clearAllSeerrData();
    } catch (e) {
      logSeerrClearFailure(e);
    }
  }, [setUser, setApi, setPluginSettings, clearAllSeerrData, queryClient]);

  const handleSessionExpired = useCallback(() => {
    if (sessionExpiredRef.current) return; // run once per session
    sessionExpiredRef.current = true;
    clearSessionState().catch((e) =>
      writeErrorLog(`Session-expiry cleanup failed: ${e?.message ?? e}`),
    );
  }, [clearSessionState]);

  useEffect(() => {
    // A pre-auth api keeps its own handling: a wrong password is no expiry.
    if (!api?.accessToken) return;
    sessionExpiredRef.current = false;
    const interceptorId = api.axiosInstance.interceptors.response.use(
      (response) => response,
      (error) => {
        if (endsSession(error)) {
          handleSessionExpired();
        }
        return Promise.reject(error);
      },
    );
    return () => {
      api.axiosInstance.interceptors.response.eject(interceptorId);
    };
  }, [api, handleSessionExpired]);

  return clearSessionState;
}
