import { getAuthenticationApi, getUserApi } from "@jellyfin/sdk/lib/utils/api";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import type { useSettings } from "@/utils/atoms/settings";
import { markExpectedError } from "@/utils/errors";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import {
  deleteAccountCredential,
  getCredentialOrForgetAccount,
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

      // The current user validates the token.
      try {
        const response = await getUserApi(apiInstance).getCurrentUser();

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

        refreshSavedAccountImage(
          serverUrl,
          credential,
          response.data.PrimaryImageTag,
        );

        // Replaces the previous account's plugin settings, or drops them when
        // the server does not answer.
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
      // Expected (a revoked token, an unreachable server): the UI says so.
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
        forgetPreviousAccount(
          queryClient,
          forgetPluginSignIns,
          clearAllSeerrData,
        );

        setUser(auth.data.User);
        storage.set("user", JSON.stringify(auth.data.User));
        setApi(
          createApiWithCustomHeaders(
            jellyfin,
            serverUrl,
            auth.data.AccessToken,
          ),
        );
        storage.set("serverUrl", serverUrl);
        storage.set("token", auth.data.AccessToken);

        await updateAccountToken(
          serverUrl,
          auth.data.User.Id || "",
          auth.data.AccessToken,
          auth.data.User.PrimaryImageTag ?? undefined,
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
      await deleteAccountCredential(serverUrl, userId);
    },
    onError: (error) => {
      console.error("Failed to remove saved credential:", error);
    },
  });

  return {
    loginWithSavedCredentialMutation,
    loginWithPasswordMutation,
    removeSavedCredentialMutation,
  };
}
