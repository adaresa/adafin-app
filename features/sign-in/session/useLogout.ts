import { useMutation } from "@tanstack/react-query";
import {
  PUSH_DEVICE_PATH,
  PUSH_REGISTRATION_TIMEOUT_MS,
} from "@/constants/Notifications";
import { endSessionOnServerAfter } from "@/utils/jellyfin/endSession";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { inRegistrationOrder } from "@/utils/pushRegistration";
import type { SessionEnv } from "./types";

/** Sign-out: the push row and the server's session end in the background, the local state at once. */
export function useLogout(
  { jellyfin, api, user }: SessionEnv,
  deviceId: string | undefined,
  clearSessionState: () => Promise<void>,
) {
  return useMutation({
    mutationFn: async () => {
      // Not awaited, but behind a registration still on its way, which would
      // otherwise bring the row back.
      if (api) {
        const pushRowDeleted = inRegistrationOrder(() =>
          api.pluginDelete(`${PUSH_DEVICE_PATH}/${deviceId}`, {
            timeout: PUSH_REGISTRATION_TIMEOUT_MS,
          }),
        )
          .then((_r) => writeInfoLog("Deleted expo push token for device"))
          .catch((_e) =>
            writeErrorLog("Failed to delete expo push token for device"),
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
