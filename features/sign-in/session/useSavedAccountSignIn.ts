import { getAuthenticationApi, getUserApi } from "@jellyfin/sdk/lib/utils/api";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import type { useSettings } from "@/utils/atoms/settings";
import { markExpectedError } from "@/utils/errors";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import {
  endSessionOnServerAfter,
  proxyHeadersNow,
} from "@/utils/jellyfin/endSession";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import {
  deleteAccountCredential,
  getAccountCredential,
  getCredentialOrForgetAccount,
  getServerAccounts,
  removeServerFromList,
  updateAccountToken,
} from "@/utils/secureCredentials";
import {
  forgetPreviousAccount,
  refreshSavedAccountImage,
  savedAccountAddress,
  sessionEndsSettledOnBoth,
} from "./accountSwitch";
import { logLoginFailure } from "./signInErrors";
import type { SessionEnv } from "./types";
import type { AccountChanges } from "./useAccountChanges";

/** Switching to a saved account, with its token or its password, and forgetting one. */
export function useSavedAccountSignIn(
  { jellyfin, setApi, setUser, queryClient, t }: SessionEnv,
  {
    forgetPluginSignIns,
    refreshStreamyfinPluginSettings,
  }: Pick<
    ReturnType<typeof useSettings>,
    "forgetPluginSignIns" | "refreshStreamyfinPluginSettings"
  >,
  clearAllSeerrData: () => Promise<void>,
  { begin, switchTo, endForgotten }: AccountChanges,
) {
  const loginWithSavedCredentialMutation = useMutation({
    mutationFn: async ({
      serverUrl: savedServerUrl,
      userId,
    }: {
      serverUrl: string;
      userId: string;
    }) => {
      if (!jellyfin) throw new Error("Jellyfin not initialized");
      const change = begin();

      const serverUrl = await savedAccountAddress(savedServerUrl);

      const credential = await getCredentialOrForgetAccount(serverUrl, userId);
      if (!credential) {
        // Nothing the app got wrong: sign in again, as for a rejected token.
        throw markExpectedError(new Error(t("server.session_expired")));
      }

      await sessionEndsSettledOnBoth(savedServerUrl, serverUrl);

      const apiInstance = createApiWithCustomHeaders(
        jellyfin,
        serverUrl,
        credential.token,
      );
      if (!apiInstance) {
        throw new Error("Failed to create API instance");
      }

      try {
        const response = await getUserApi(apiInstance).getCurrentUser();

        const isLive = await switchTo(
          { serverUrl, token: credential.token, change },
          () => {
            forgetPreviousAccount(
              queryClient,
              forgetPluginSignIns,
              clearAllSeerrData,
            );
            setApi(apiInstance);
            setUser(response.data);
            storage.set("serverUrl", serverUrl);
            storage.set("token", credential.token);
            storage.set("user", JSON.stringify(response.data));
          },
        );
        if (!isLive) return;

        refreshSavedAccountImage(
          serverUrl,
          credential,
          response.data.PrimaryImageTag,
        );

        await refreshStreamyfinPluginSettings({ atSignIn: true });
      } catch (error) {
        if (axios.isAxiosError(error)) {
          if (
            error.response?.status === 401 ||
            error.response?.status === 403
          ) {
            await deleteAccountCredential(serverUrl, userId);
            throw markExpectedError(new Error(t("server.session_expired")));
          }

          if (!error.response) {
            throw markExpectedError(new Error(t("home.server_unreachable")));
          }
        }

        // A network failure that is not an axios error.
        if (
          error instanceof Error &&
          (error.message.toLowerCase().includes("network") ||
            error.message.toLowerCase().includes("econnrefused") ||
            error.message.toLowerCase().includes("timeout"))
        ) {
          throw markExpectedError(new Error(t("home.server_unreachable")));
        }

        throw error;
      }
    },
    onError: (error) => {
      console.warn("Quick login failed:", error);
    },
  });

  const loginWithPasswordMutation = useMutation({
    mutationFn: async ({
      serverUrl: savedServerUrl,
      username,
      password,
    }: {
      serverUrl: string;
      username: string;
      password: string;
    }) => {
      if (!jellyfin) throw new Error("Jellyfin not initialized");
      const change = begin();

      const serverUrl = await savedAccountAddress(savedServerUrl);
      await sessionEndsSettledOnBoth(savedServerUrl, serverUrl);

      const apiInstance = createApiWithCustomHeaders(jellyfin, serverUrl);
      if (!apiInstance) {
        throw new Error("Failed to create API instance");
      }

      writeInfoLog(`Login (saved server): authenticating against ${serverUrl}`);
      const auth = await getAuthenticationApi(apiInstance)
        .authenticateUserByName({
          authenticateUserByName: { Username: username, Pw: password },
        })
        .catch((error) => {
          logLoginFailure(
            `Login (saved server) failed against ${serverUrl}`,
            error,
          );
          throw error;
        });

      if (auth.data.AccessToken && auth.data.User) {
        const { AccessToken: token, User: user } = auth.data;
        const isLive = await switchTo({ serverUrl, token, change }, () => {
          forgetPreviousAccount(
            queryClient,
            forgetPluginSignIns,
            clearAllSeerrData,
          );
          setUser(user);
          storage.set("user", JSON.stringify(user));
          setApi(createApiWithCustomHeaders(jellyfin, serverUrl, token));
          storage.set("serverUrl", serverUrl);
          storage.set("token", token);
        });
        if (!isLive) {
          // Nobody holds the token the password just got.
          endSessionOnServerAfter(Promise.resolve(), {
            jellyfin,
            serverUrl,
            token,
            userId: user.Id,
          });
          return;
        }

        await updateAccountToken(
          serverUrl,
          user.Id || "",
          token,
          user.PrimaryImageTag ?? undefined,
        );

        await refreshStreamyfinPluginSettings({ atSignIn: true });
      }
    },
    onError: (error) => {
      console.error("Password login failed:", error);
      throw error;
    },
  });

  const removeSavedCredentialMutation = useMutation({
    mutationFn: async ({
      serverUrl,
      userId,
    }: {
      serverUrl: string;
      userId: string;
    }) => {
      // A keychain that will not hand the token over must not keep the account.
      const credential = await getAccountCredential(serverUrl, userId).catch(
        () => null,
      );
      const forgotten = deleteAccountCredential(serverUrl, userId);
      endForgotten(forgotten, serverUrl, credential);
      await forgotten;
    },
    onError: (error) => {
      console.error("Failed to remove saved credential:", error);
    },
  });

  const removeSavedServerMutation = useMutation({
    mutationFn: async (serverUrl: string) => {
      const credentials = await getServerAccounts(serverUrl);
      // Read before they go with the server: its gateway refuses the ends without them.
      const headers = proxyHeadersNow(serverUrl);
      const forgotten = removeServerFromList(serverUrl);
      for (const credential of credentials) {
        endForgotten(forgotten, serverUrl, credential, headers);
      }
      await forgotten;
    },
    onError: (error) => {
      console.error("Failed to remove saved server:", error);
    },
  });

  return {
    loginWithSavedCredentialMutation,
    loginWithPasswordMutation,
    removeSavedCredentialMutation,
    removeSavedServerMutation,
  };
}
