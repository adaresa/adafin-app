import "@/augmentations";
import { useQueryClient } from "@tanstack/react-query";
import { atom, useAtom, useAtomValue } from "jotai";
import type React from "react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { forgetShownBadges } from "@/design/shownBadges";
import { useSeerr } from "@/features/seerr/useSeerr";
import {
  authorizationHeaders,
  useJellyfinClient,
} from "@/features/sign-in/session/jellyfinClient";
import type {
  JellyfinContextValue,
  SessionEnv,
} from "@/features/sign-in/session/types";
import { useAccountChanges } from "@/features/sign-in/session/useAccountChanges";
import { useAccountLogin } from "@/features/sign-in/session/useAccountLogin";
import { useLogout } from "@/features/sign-in/session/useLogout";
import { useProtectedRoute } from "@/features/sign-in/session/useProtectedRoute";
import { useSavedAccountSignIn } from "@/features/sign-in/session/useSavedAccountSignIn";
import { useSeerrApiKeySignIn } from "@/features/sign-in/session/useSeerrApiKeySignIn";
import { useServerSelection } from "@/features/sign-in/session/useServerSelection";
import { useSessionExpiry } from "@/features/sign-in/session/useSessionExpiry";
import { useSessionRestore } from "@/features/sign-in/session/useSessionRestore";
import { useShareWithWatch } from "@/features/watchApp/useShareWithWatch";
import { useQuickConnect } from "@/hooks/useQuickConnect";
import { WatchLinkNative } from "@/modules/watch-link";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { normalizeHttpBaseUrl } from "@/utils/customHeaders";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { storage } from "@/utils/mmkv";
import { onAppForeground } from "@/utils/onAppForeground";
import { store } from "@/utils/store";
import { clearTVDiscoverySafely } from "@/utils/tvDiscovery/sync";

export { getServerUrlFromStorage } from "@/features/sign-in/session/storedSession";
export { apiAtom, userAtom };
export const cacheVersionAtom = atom<number>(0);
// Set by a login that wants the account saved; the picker shows at the root once authorized,
// since the login screen unmounts then.
export const pendingAccountSaveAtom = atom<{ serverName?: string } | null>(
  null,
);

const JellyfinContext = createContext<JellyfinContextValue | undefined>(
  undefined,
);

/** On its own: it draws again on every navigation. */
const ProtectedRoute = ({ loaded }: { loaded: boolean }) => {
  useProtectedRoute(useAtomValue(userAtom), loaded);
  return null;
};

/** On its own for the same reason: it draws again with every setting. */
const WatchSignIn = ({ loaded }: { loaded: boolean }) => {
  useShareWithWatch(loaded);
  return null;
};

/** Wiring only; the layers in `features/sign-in/session/` run their effects in this order. */
export const JellyfinProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { jellyfin, deviceId } = useJellyfinClient();

  const { t } = useTranslation();

  const [api, setApi] = useAtom(apiAtom);
  const [user, setUser] = useAtom(userAtom);
  // Sign-out, an expired session and a user switch all change the user: the
  // next account's "New" badges pop for it too.
  const userId = user?.Id;
  useEffect(() => {
    if (userId !== undefined) forgetShownBadges();
  }, [userId]);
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

  const accountChanges = useAccountChanges(jellyfin, api);
  const clearSessionState = useSessionExpiry(
    env,
    setPluginSettings,
    clearAllSeerrData,
    accountChanges.wasLeft,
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
      // Or the plugin's locks and Seerr address would wait for the next foreground.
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
  const logoutMutation = useLogout(
    env,
    deviceId,
    clearSessionState,
    accountChanges.signedOut,
  );
  const {
    loginWithSavedCredentialMutation,
    loginWithPasswordMutation,
    removeSavedCredentialMutation,
    removeSavedServerMutation,
  } = useSavedAccountSignIn(
    env,
    pluginActions,
    clearAllSeerrData,
    accountChanges,
  );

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

  // Made anew each render, and read when called.
  const latest = useRef({ discoverServers, saveCurrentAccount });
  latest.current = { discoverServers, saveCurrentAccount };

  const setServer = setServerMutation.mutateAsync;
  const removeServer = removeServerMutation.mutateAsync;
  const login = loginMutation.mutateAsync;
  const logout = logoutMutation.mutateAsync;
  const signInSaved = loginWithSavedCredentialMutation.mutateAsync;
  const signInWithPassword = loginWithPasswordMutation.mutateAsync;
  const removeSaved = removeSavedCredentialMutation.mutateAsync;
  const removeSavedServer = removeSavedServerMutation.mutateAsync;

  // Kept while nothing in it changes: a mutation's `mutateAsync` stays the same.
  const contextValue = useMemo<JellyfinContextValue>(
    () => ({
      discoverServers: (url) => latest.current.discoverServers(url),
      // Kept as typed (a deep link keeps the trailing slash); later reads key on this spelling.
      setServer: (server) =>
        setServer({
          ...server,
          address: normalizeHttpBaseUrl(server.address),
        }),
      removeServer: () => removeServer(),
      login: (username, password, serverName, options) =>
        login({ username, password, serverName, options }),
      saveCurrentAccount: (options) =>
        latest.current.saveCurrentAccount(options),
      logout: () => logout(),
      initiateQuickConnect,
      stopQuickConnectPolling,
      isQuickConnectApproved,
      quickConnectStatus,
      loginWithSavedCredential: (serverUrl, userId) =>
        signInSaved({ serverUrl, userId }),
      loginWithPassword: (serverUrl, username, password) =>
        signInWithPassword({ serverUrl, username, password }),
      removeSavedCredential: (serverUrl, userId) =>
        removeSaved({ serverUrl, userId }),
      removeSavedServer: (serverUrl) => removeSavedServer(serverUrl),
      switchServerUrl,
    }),
    [
      setServer,
      removeServer,
      login,
      logout,
      initiateQuickConnect,
      stopQuickConnectPolling,
      isQuickConnectApproved,
      quickConnectStatus,
      signInSaved,
      signInWithPassword,
      removeSaved,
      removeSavedServer,
      switchServerUrl,
    ],
  );

  return (
    <JellyfinContext.Provider value={contextValue}>
      {children}
      <ProtectedRoute loaded={loaded} />
      {WatchLinkNative ? <WatchSignIn loaded={loaded} /> : null}
    </JellyfinContext.Provider>
  );
};

export const useJellyfin = (): JellyfinContextValue => {
  const context = useContext(JellyfinContext);
  if (!context)
    throw new Error("useJellyfin must be used within a JellyfinProvider");
  return context;
};
