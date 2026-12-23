import * as Device from "expo-device";
import type { EventSubscription } from "expo-modules-core";
import type {
  Notification,
  NotificationResponse,
} from "expo-notifications/build/Notifications.types";
import type {
  DevicePushToken,
  ExpoPushToken,
} from "expo-notifications/build/Tokens.types";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
  EXPO_PROJECT_ID,
  NOTIFICATION_PERMISSIONS,
  PERMISSION_ASKED_KEY,
} from "@/constants/Notifications";
import useRouter from "@/hooks/useAppRouter";
import { userAtom } from "@/providers/JellyfinProvider";
import {
  registerBackgroundFetchAsyncSessions,
  unregisterBackgroundFetchAsyncSessions,
} from "@/utils/background-tasks";
import { writeErrorLog, writeInfoLog, writeToLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { offerSettingsLinkOnce } from "@/utils/notificationPermissions";
import { isPlainTap, notificationRoute } from "@/utils/notificationRoute";

/** Asks once, and only someone signed in: before that nothing says what the notifications are for. */
const checkAndRequestPermissions = async (
  Notifications: any,
  signedIn: boolean,
) => {
  try {
    const hasAskedBefore = storage.getString(PERMISSION_ASKED_KEY);
    let granted = false;
    if (hasAskedBefore !== "true" && !signedIn) return false;
    if (hasAskedBefore !== "true") {
      const { status } = await Notifications.requestPermissionsAsync(
        NOTIFICATION_PERMISSIONS,
      );
      granted = status === "granted";
      if (granted) {
        writeToLog("INFO", "Notification permissions granted.");
        console.log("Notification permissions granted.");
      } else {
        writeToLog("ERROR", "Notification permissions denied.");
        console.log("Notification permissions denied.");
      }
      storage.set(PERMISSION_ASKED_KEY, "true");
    } else {
      const { status } = await Notifications.getPermissionsAsync();
      granted = status === "granted";
      if (granted && Platform.OS === "ios") {
        await offerSettingsLinkOnce(Notifications, storage);
      }
      if (!granted) {
        writeToLog(
          "ERROR",
          "Notification permissions denied (already asked before).",
        );
        console.log("Notification permissions denied (already asked before).");
      }
    }
    return granted;
  } catch (error) {
    writeToLog(
      "ERROR",
      "Error checking/requesting notification permissions:",
      error,
    );
    console.error("Error checking/requesting notification permissions:", error);
    return false;
  }
};

/**
 * Listens for notifications from mount on and registers this device; returns
 * the Expo push token once known. Listeners are added once, so no response is
 * missed. The registration re-runs for another user or admin flag only:
 * `userAtom` takes a new object with the same Id twice per launch.
 */
export const useNotificationRegistration = (): ExpoPushToken | undefined => {
  const user = useAtomValue(userAtom);
  const userId = user?.Id;
  const isAdministrator = !!user?.Policy?.IsAdministrator;

  const router = useRouter();
  // The response listener outlives any one router.
  const latestRouter = useRef(router);
  latestRouter.current = router;

  const [expoPushToken, setExpoPushToken] = useState<ExpoPushToken>();
  const tokenFetch = useRef<"idle" | "pending" | "done">("idle");
  // Only the latest run may register or unregister the sessions task.
  const registrationRunRef = useRef(0);

  useEffect(() => {
    if (Platform.isTV) return;
    const Notifications = require("expo-notifications");

    const received: EventSubscription =
      Notifications.addNotificationReceivedListener(
        (notification: Notification) => {
          // Only the title: the whole notification hits the deprecated
          // dataString getter.
          console.log(
            "Notification received while app running:",
            notification.request.content.title,
          );
        },
      );

    const response: EventSubscription =
      Notifications.addNotificationResponseReceivedListener(
        (response: NotificationResponse) => {
          // Buttons are useNotificationActions' and open nothing.
          if (!isPlainTap(response, Notifications.DEFAULT_ACTION_IDENTIFIER)) {
            return;
          }
          const { title, data } = response.notification.request.content;
          writeInfoLog(`Notification ${title} opened`, data);

          const url = notificationRoute(data);

          writeInfoLog(`Notification attempting to redirect to ${url}`);
          if (url) {
            latestRouter.current.push(url as never);
          }
        },
      );

    // The device token can roll while the app runs, and the old Expo token
    // stops delivering. The native side also emits the token the registration
    // asked for, so this refreshes nothing until that got a token.
    const pushToken: EventSubscription = Notifications.addPushTokenListener(
      (devicePushToken: DevicePushToken) => {
        if (tokenFetch.current !== "done") return;
        Notifications.getExpoPushTokenAsync({
          projectId: EXPO_PROJECT_ID,
          devicePushToken,
        })
          .then((token: ExpoPushToken) => {
            tokenFetch.current = "done";
            setExpoPushToken(token);
          })
          .catch((reason: any) => {
            writeErrorLog("Failed to refresh Expo push token", reason);
          });
      },
    );

    return () => {
      received?.remove();
      response?.remove();
      pushToken?.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.isTV) return;
    const Notifications = require("expo-notifications");

    const registerNotifications = async () => {
      const run = ++registrationRunRef.current;
      // The task would keep polling sessions under a non-admin account.
      // Before the permission check: a revoked permission must not keep it.
      if (!isAdministrator) {
        void unregisterBackgroundFetchAsyncSessions().then((unregistered) => {
          if (!unregistered) {
            console.warn("Failed to unregister the sessions background task");
          }
        });
      }
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "default",
        });

        await Notifications.setNotificationChannelAsync("downloads", {
          name: "Downloads",
          importance: Notifications.AndroidImportance.DEFAULT,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#FF231F7C",
        });
      }

      const granted = await checkAndRequestPermissions(Notifications, !!userId);
      if (!granted) {
        // Without the permission the badge shows nothing; don't poll for it.
        if (isAdministrator && run === registrationRunRef.current) {
          void unregisterBackgroundFetchAsyncSessions();
        }
        console.log(
          "Notification permissions not granted, skipping background fetch and push token registration.",
        );
        return;
      }
      if (run !== registrationRunRef.current) return;

      if (isAdministrator) {
        await registerBackgroundFetchAsyncSessions();
      }

      if (Device.isDevice && tokenFetch.current === "idle") {
        tokenFetch.current = "pending";
        Notifications.getExpoPushTokenAsync({
          projectId: EXPO_PROJECT_ID,
        })
          .then((token: ExpoPushToken) => {
            // The roll listener's token is newer than this fetch's.
            if (tokenFetch.current === "done") return;
            if (token) {
              console.log("Expo push token obtained");
              tokenFetch.current = "done";
              setExpoPushToken(token);
            } else {
              tokenFetch.current = "idle";
            }
          })
          .catch((reason: any) => {
            tokenFetch.current = "idle";
            console.error("Failed to get push token:", reason);
            writeErrorLog("Failed to get Expo push token", reason);
          });
      }
    };

    void registerNotifications();
  }, [userId, isAdministrator]);

  return expoPushToken;
};
