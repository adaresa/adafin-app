import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import {
  NOTIFICATION_CAPABILITIES,
  PUSH_REGISTRATION_TIMEOUT_MS,
  STREAMYFIN_PUSH_DEVICE_PATH,
} from "@/constants/Notifications";
import {
  apiAtom,
  getServerUrlFromStorage,
  userAtom,
} from "@/providers/JellyfinProvider";
import {
  customHeadersVersionAtom,
  getJellyfinHeaders,
  hasHeaders,
} from "@/utils/customHeaders";
import { getOrSetDeviceId } from "@/utils/device";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { useNotificationPaths } from "@/utils/notificationPaths";
import {
  hasNoPushRoute,
  inRegistrationOrder,
  markNoPushRoute,
  pushRegistrationKey,
  statusOf,
} from "@/utils/pushRegistration";

/** Registers this device's push token with the signed-in server's plugin. */
export const usePushRegistration = (
  token: string | undefined,
  language: string,
): void => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  // Bumped by an edit of the custom headers, which changes no api.
  const headersVersion = useAtomValue(customHeadersVersionAtom);

  // Adafin's plugin may be found after the sign in, by the capabilities.
  const { device: devicePath } = useNotificationPaths(api?.basePath);

  // After a burst of changes only the latest key goes out.
  const latest = useRef<string | null>(null);
  // Posted once per server, route, user, token, language and poster address: the api
  // and the user change identity on sign in, which posted the token twice.
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.isTV) return;

    // The primary address, kept when the api moves to the LAN one: the poster
    // is fetched from it wherever the phone is.
    const serverUrl = api ? getServerUrlFromStorage() : null;
    // The system fetches the poster with none of the app's headers: a server
    // that needs some gets no address, and posterless notifications.
    const posterServerUrl =
      serverUrl && !hasHeaders(getJellyfinHeaders(serverUrl))
        ? serverUrl
        : undefined;

    const key = pushRegistrationKey(
      serverUrl,
      user?.Id,
      token,
      language,
      posterServerUrl,
      NOTIFICATION_CAPABILITIES,
      devicePath,
    );
    latest.current = key;
    if (!key || !serverUrl || !api || !user?.Id || !token) {
      // Signed out, which deleted the device: the same sign in posts again.
      sent.current = null;
      return;
    }

    const registration = {
      token,
      deviceId: getOrSetDeviceId(),
      userId: user.Id,
      language,
      serverUrl: posterServerUrl,
      // So the plugin adds no field we would hide the message for.
      capabilities: NOTIFICATION_CAPABILITIES,
    };

    // In order: two posts in flight could land the wrong way round.
    void inRegistrationOrder(async () => {
      if (latest.current !== key || sent.current === key) return;
      // Held as sent, so the next run posts nothing either.
      sent.current = key;
      if (hasNoPushRoute(serverUrl, devicePath)) return;
      try {
        await api.pluginPost(devicePath, registration, {
          timeout: PUSH_REGISTRATION_TIMEOUT_MS,
        });
      } catch (error) {
        const status = statusOf(error);
        if (status === 404) {
          // No plugin on this server takes push devices: not an error.
          // Adafin's own route is only used while it is offered, so a 404 there
          // is news that has not arrived yet, not a server to leave for a day.
          if (devicePath === STREAMYFIN_PUSH_DEVICE_PATH) {
            markNoPushRoute(serverUrl, devicePath);
          }
          writeInfoLog("This server takes no push devices; asking again later");
          return;
        }
        // Forgotten, so the next run posts again.
        sent.current = null;
        writeErrorLog(
          `Failed to push expo push token to plugin (${status ?? "no answer"})`,
        );
      }
    });
  }, [api, token, user, language, headersVersion, devicePath]);
};
