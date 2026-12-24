import { useMutation } from "@tanstack/react-query";
import {
  ADAFIN_PUSH_DEVICE_PATH,
  PUSH_REGISTRATION_TIMEOUT_MS,
  STREAMYFIN_PUSH_DEVICE_PATH,
} from "@/constants/Notifications";
import { endSessionOnServerAfter } from "@/utils/jellyfin/endSession";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { notificationPaths } from "@/utils/notificationPaths";
import { inRegistrationOrder, statusOf } from "@/utils/pushRegistration";
import type { SessionEnv } from "./types";
import type { AccountChanges } from "./useAccountChanges";

/** Sign-out: the push row and the server's session end in the background, the local state at once. */
export function useLogout(
  { jellyfin, api, user }: SessionEnv,
  deviceId: string | undefined,
  clearSessionState: () => Promise<void>,
  signedOut: AccountChanges["signedOut"],
) {
  return useMutation({
    mutationFn: async () => {
      signedOut(api?.accessToken);
      // Behind a registration still on its way, which would bring the row back.
      if (api) {
        const pushRowDeleted = inRegistrationOrder(() =>
          Promise.all(
            // Wherever it may be registered: a plugin that offers no
            // notifications now may have taken the phone before.
            [
              ...new Set([
                notificationPaths(api.basePath).device,
                ADAFIN_PUSH_DEVICE_PATH,
                STREAMYFIN_PUSH_DEVICE_PATH,
              ]),
            ].map((path) =>
              api
                .pluginDelete(`${path}/${deviceId}`, {
                  timeout: PUSH_REGISTRATION_TIMEOUT_MS,
                })
                .then(() => writeInfoLog("Deleted expo push token for device"))
                .catch((error) =>
                  // A server with no device route never held the token.
                  statusOf(error) === 404
                    ? undefined
                    : writeErrorLog(
                        `Failed to delete expo push token for device (${statusOf(error) ?? "no answer"})`,
                      ),
                ),
            ),
          ),
        );

        // After the push row, whose delete is sent with the token this ends.
        const { basePath, accessToken } = api;
        if (jellyfin && accessToken) {
          endSessionOnServerAfter(pushRowDeleted, {
            jellyfin,
            serverUrl: basePath,
            token: accessToken,
            userId: user?.Id,
          });
        }
      }

      await clearSessionState();
    },
    onError: (error) => {
      console.error("Logout failed:", error);
    },
  });
}
