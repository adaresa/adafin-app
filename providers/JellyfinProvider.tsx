import "@/augmentations";
import { useQueryClient } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import type React from "react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import { useSeerr } from "@/features/seerr/useSeerr";
import {
  authorizationHeaders,
  useJellyfinClient,
} from "@/features/sign-in/session/jellyfinClient";
import type {
  JellyfinContextValue,
  SessionEnv,
} from "@/features/sign-in/session/types";
import { useAccountLogin } from "@/features/sign-in/session/useAccountLogin";
import { useLogout } from "@/features/sign-in/session/useLogout";
import { useProtectedRoute } from "@/features/sign-in/session/useProtectedRoute";
import { useSavedAccountSignIn } from "@/features/sign-in/session/useSavedAccountSignIn";
import { useSeerrApiKeySignIn } from "@/features/sign-in/session/useSeerrApiKeySignIn";
import { useServerSelection } from "@/features/sign-in/session/useServerSelection";
import { useSessionExpiry } from "@/features/sign-in/session/useSessionExpiry";
import { useSessionRestore } from "@/features/sign-in/session/useSessionRestore";
import { useQuickConnect } from "@/hooks/useQuickConnect";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { normalizeHttpBaseUrl } from "@/utils/customHeaders";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { storage } from "@/utils/mmkv";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { clearTVDiscoverySafely } from "@/utils/tvDiscovery/sync";

export { getServerUrlFromStorage } from "@/features/sign-in/session/storedSession";
// Re-exported so the many importers of the atoms from here keep working.
export { apiAtom, userAtom };
export const cacheVersionAtom = atom<number>(0);
// Set by a login flow that wants the account saved: the picker shows once the
// session is authorized, at the root, since the login screen unmounts then
// (PendingAccountSaveModal).
export const pendingAccountSaveAtom = atom<{ serverName?: string } | null>(
  null,
);

const JellyfinContext = createContext<JellyfinContextValue | undefined>(
  undefined,
);

/**
 * Wiring only: the layers live in `features/sign-in/session/`. Their order is
 * the order their effects run in.
 */
export const JellyfinProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { jellyfin, deviceId } = useJellyfinClient();

  const { t } = useTranslation();

  const [api, setApi] = useAtom(apiAtom);
  const [user, setUser] = useAtom(userAtom);
  const {
    settings,
    setPluginSettings,
    forgetPluginSignIns,
    refreshStreamyfinPluginSettings,
  } = useSettings();
  const { clearAllSeerrData, seerrUser, setSeerrUser } = useSeerr();
  const queryClient = useQueryClient();
  const env: SessionEnv = {
    jellyfin,
    api,
    setApi,
    user,
    setUser,
    queryClient,
    t,
  };
  const pluginActions = {
    forgetPluginSignIns,
    refreshStreamyfinPluginSettings,
  };

  useSeerrApiKeySignIn(api, user, settings, seerrUser, setSeerrUser);

  const clearSessionState = useSessionExpiry(
    env,
    setPluginSettings,
    clearAllSeerrData,
  );

  const headers = useMemo(() => authorizationHeaders(deviceId), [deviceId]);

  const {
    initiateQuickConnect,
    stopQuickConnectPolling,
    isQuickConnectApproved,
    quickConnectStatus,
  } = useQuickConnect({
    api: deviceId && jellyfin ? api : null,
    headers,
    onAuthenticated: async ({ AccessToken, User }, sourceApi) => {
      if (!jellyfin) return;
      setUser(User);
      setApi(
        createApiWithCustomHeaders(jellyfin, sourceApi.basePath, AccessToken),
      );
      storage.set("token", AccessToken);
      storage.set("user", JSON.stringify(User));
      // As every other sign-in does, or the plugin's locks and Seerr address
      // waited for the next return to the foreground.
      await refreshStreamyfinPluginSettings();
    },
  });

  useEffect(() => {
    (async () => {
      await refreshStreamyfinPluginSettings();
    })();
  }, []);

  useEffect(() => {
    store.set(apiAtom, api);
  }, [api]);

  // The refresh reads the session when it runs, so it is registered once.
  useEffect(
    () => onAppForeground(refreshStreamyfinPluginSettings),
    [refreshStreamyfinPluginSettings],
  );

  const { discoverServers, setServerMutation, removeServerMutation } =
    useServerSelection(env);
  const { saveCurrentAccount, loginMutation } = useAccountLogin(
    env,
    pluginActions,
    setSeerrUser,
  );
  const logoutMutation = useLogout(env, deviceId, clearSessionState);
  const {
    loginWithSavedCredentialMutation,
    loginWithPasswordMutation,
    removeSavedCredentialMutation,
  } = useSavedAccountSignIn(env, pluginActions, clearAllSeerrData);

  const switchServerUrl = useCallback(
    (newUrl: string) => {
      if (!jellyfin || !api?.accessToken) return;

      clearTVDiscoverySafely();
      const newApi = createApiWithCustomHeaders(
        jellyfin,
        newUrl,
        api.accessToken,
      );
      setApi(newApi);
      // Storage keeps the remote URL as the primary one.
    },
    [jellyfin, api?.accessToken],
  );

  const loaded = useSessionRestore(env);

  const contextValue: JellyfinContextValue = {
    discoverServers,
    // A deep link hands the address over as typed, trailing slash included,
    // while the SDK strips it off `api.basePath`; every later read keys on the
    // spelling stored here.
    setServer: (server) =>
      setServerMutation.mutateAsync({
        ...server,
        address: normalizeHttpBaseUrl(server.address),
      }),
    removeServer: () => removeServerMutation.mutateAsync(),
    login: (username, password, serverName, options) =>
      loginMutation.mutateAsync({ username, password, serverName, options }),
    saveCurrentAccount,
    logout: () => logoutMutation.mutateAsync(),
    initiateQuickConnect,
    stopQuickConnectPolling,
    isQuickConnectApproved,
    quickConnectStatus,
    loginWithSavedCredential: (serverUrl, userId) =>
      loginWithSavedCredentialMutation.mutateAsync({ serverUrl, userId }),
    loginWithPassword: (serverUrl, username, password) =>
      loginWithPasswordMutation.mutateAsync({ serverUrl, username, password }),
    removeSavedCredential: (serverUrl, userId) =>
      removeSavedCredentialMutation.mutateAsync({ serverUrl, userId }),
    switchServerUrl,
  };

  useProtectedRoute(user, loaded);

  return (
    <JellyfinContext.Provider value={contextValue}>
      {children}
    </JellyfinContext.Provider>
  );
};

export const useJellyfin = (): JellyfinContextValue => {
  const context = useContext(JellyfinContext);
  if (!context)
    throw new Error("useJellyfin must be used within a JellyfinProvider");
  return context;
};
