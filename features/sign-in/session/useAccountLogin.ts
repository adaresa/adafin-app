import { getAuthenticationApi } from "@jellyfin/sdk/lib/utils/api";
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner-native";
import { SeerrApi, type useSeerr } from "@/features/seerr/useSeerr";
import { userAtom } from "@/utils/atoms/api";
import { settingsAtom, type useSettings } from "@/utils/atoms/settings";
import { getIntegrationHeaders } from "@/utils/customHeaders";
import { markExpectedError } from "@/utils/errors";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import {
  endSessionOnServerAfter,
  sessionEndsSettled,
} from "@/utils/jellyfin/endSession";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { hashPIN, saveAccountCredential } from "@/utils/secureCredentials";
import { saveSeerrPassword } from "@/utils/seerrPassword";
import { signInWithQuickConnect } from "@/utils/seerrQuickConnect";
import {
  holdSeerrSignIn,
  signInToSeerrAtLogin,
} from "@/utils/seerrSignInAtLogin";
import { store } from "@/utils/store";
import { loginErrorFor, logLoginFailure } from "./signInErrors";
import type { LoginOptions, SaveAccountOptions, SessionEnv } from "./types";

type SettingsActions = ReturnType<typeof useSettings>;

/** Signing in with a password at the selected server, and saving the session as an account. */
export function useAccountLogin(
  { jellyfin, api, setApi, user, setUser, t }: SessionEnv,
  {
    forgetPluginSignIns,
    refreshStreamyfinPluginSettings,
  }: Pick<
    SettingsActions,
    "forgetPluginSignIns" | "refreshStreamyfinPluginSettings"
  >,
  setSeerrUser: ReturnType<typeof useSeerr>["setSeerrUser"],
) {
  // Used by the save-account picker, which shows once the session is authorized.
  const saveCurrentAccount = useCallback(
    async (options?: SaveAccountOptions) => {
      const token = storage.getString("token");
      if (!api?.basePath || !user?.Id || !user.Name || !token) return;
      const securityType = options?.securityType || "none";
      let pinHash: string | undefined;
      if (securityType === "pin") {
        // A "pin" credential without its hash could never be unlocked.
        if (!options?.pinCode) throw new Error("PIN code is required");
        pinHash = await hashPIN(options.pinCode);
      }
      await saveAccountCredential({
        serverUrl: api.basePath,
        serverName: options?.serverName || "",
        token,
        userId: user.Id,
        username: user.Name,
        savedAt: Date.now(),
        securityType,
        pinHash,
        primaryImageTag: user.PrimaryImageTag ?? undefined,
      });
    },
    [api?.basePath, user],
  );

  const loginMutation = useMutation({
    mutationFn: async ({
      username,
      password,
      serverName,
      options,
    }: {
      username: string;
      password: string;
      serverName?: string;
      options?: LoginOptions;
    }) => {
      if (!api || !jellyfin) throw new Error("API not initialized");

      // An end still on its way would end this session too. And a server
      // picked meanwhile would get this token saved beside its address.
      const selectedServer = storage.getString("serverUrl");
      await sessionEndsSettled(api.basePath);
      if (storage.getString("serverUrl") !== selectedServer) {
        throw markExpectedError(new Error(t("login.server_changed")));
      }

      try {
        writeInfoLog(`Login: authenticating against ${api.basePath}`);
        // Authenticating writes the token into the Api that asked (SDK 1.0);
        // apiAtom's must not change before the session is published below.
        const loginApi = createApiWithCustomHeaders(jellyfin, api.basePath);
        const auth = await getAuthenticationApi(
          loginApi,
        ).authenticateUserByName({
          authenticateUserByName: { Username: username, Pw: password },
        });

        if (auth.data.AccessToken && auth.data.User) {
          // Another server picked while the password was checked: the session
          // opened here is held by no one, so it is ended.
          if (storage.getString("serverUrl") !== selectedServer) {
            endSessionOnServerAfter(Promise.resolve(), {
              jellyfin,
              serverUrl: api.basePath,
              token: auth.data.AccessToken,
              userId: auth.data.User.Id,
            });
            throw markExpectedError(new Error(t("login.server_changed")));
          }

          // Held from before the session is set, or SeerrAutoLogin would open
          // a second Seerr session once the plugin's address reaches it.
          const endSeerrSignIn = holdSeerrSignIn(auth.data.User.Id);
          let seerrSignIn: Promise<void> | undefined;
          try {
            // The previous session's sign-ins; its other plugin settings stay
            // until the refresh below replaces them.
            forgetPluginSignIns();
            setUser(auth.data.User);
            storage.set("user", JSON.stringify(auth.data.User));
            // Kept: the Seerr Quick Connect below speaks for the user with it.
            const authedApi = createApiWithCustomHeaders(
              jellyfin,
              api.basePath,
              auth.data?.AccessToken,
            );
            setApi(authedApi);
            storage.set("token", auth.data?.AccessToken);

            if (api.basePath && options?.saveAccount) {
              const securityType = options.securityType || "none";
              let pinHash: string | undefined;

              if (securityType === "pin" && options.pinCode) {
                pinHash = await hashPIN(options.pinCode);
              }
              if (securityType === "pin" && !pinHash) {
                // A "pin" credential without its hash could never be unlocked;
                // skip the save rather than fail a login that succeeded.
                writeErrorLog("Account save skipped: PIN required but missing");
                toast.error(t("save_account.not_saved"));
              } else {
                await saveAccountCredential({
                  serverUrl: api.basePath,
                  serverName: serverName || "",
                  token: auth.data.AccessToken,
                  userId: auth.data.User.Id || "",
                  username,
                  savedAt: Date.now(),
                  securityType,
                  pinHash,
                  primaryImageTag: auth.data.User.PrimaryImageTag ?? undefined,
                });
              }
            }

            const recentPluginSettings = await refreshStreamyfinPluginSettings({
              atSignIn: true,
            });
            // With a plugin API key, useSeerrApiKeySignIn signs in without a
            // password: no password session here, and none stored.
            if (
              recentPluginSettings?.seerrServerUrl?.value &&
              !recentPluginSettings?.seerrApiKey?.value
            ) {
              const seerrApi = new SeerrApi(
                recentPluginSettings.seerrServerUrl.value,
                getIntegrationHeaders("seerr"),
              );
              const jellyfinServerUrl = api.basePath;
              const jellyfinUserId = auth.data.User.Id;
              const stillCurrent = () =>
                store.get(userAtom)?.Id === jellyfinUserId;
              // Not awaited: a Seerr out of reach would hold the login for the
              // platform's request timeout, once per request.
              seerrSignIn = signInToSeerrAtLogin({
                quickConnect: () =>
                  signInWithQuickConnect(seerrApi, authedApi, stillCurrent),
                test: () => seerrApi.test({ quiet: true }),
                login: () => seerrApi.login(username, password),
                forget: () => seerrApi.forget(),
                stillCurrent,
                signedIn: setSeerrUser,
                // Secure store, never MMKV; the autoLoginSeerr toggle opts out.
                rememberPassword: () => {
                  const autoLogin =
                    store.get(settingsAtom)?.autoLoginSeerr !== false;
                  if (jellyfinServerUrl && jellyfinUserId && autoLogin) {
                    saveSeerrPassword(
                      jellyfinServerUrl,
                      jellyfinUserId,
                      password,
                    ).catch((e) =>
                      writeErrorLog(`Could not store Seerr password: ${e}`),
                    );
                  }
                },
              });
            }
          } finally {
            if (seerrSignIn) void seerrSignIn.finally(endSeerrSignIn);
            else endSeerrSignIn();
          }
        }
      } catch (error) {
        logLoginFailure(`Login failed against ${api.basePath}`, error);
        // Only a translated message for the form leaves here: expected.
        throw loginErrorFor(error, t) ?? error;
      }
    },
    onError: (error) => {
      console.error("Login failed:", error);
    },
  });

  return { saveCurrentAccount, loginMutation };
}
