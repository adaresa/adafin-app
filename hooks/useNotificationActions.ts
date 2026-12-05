import type { QueryClient } from "@tanstack/react-query";
import type * as NotificationsType from "expo-notifications";
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { toast } from "sonner-native";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { handleNotificationAction } from "@/utils/notificationActions";
import {
  type MyNotifications,
  myNotificationsKey,
} from "@/utils/notificationPreferences";
import { isPlainTap } from "@/utils/notificationRoute";

// Left out of TV builds (react-native.config.js), where loading it fails.
const Notifications = Platform.isTV
  ? null
  : (require("expo-notifications") as typeof NotificationsType);

type Response = Parameters<typeof handleNotificationAction>[0];

const isButton = (response: Response | null): response is Response =>
  !!response &&
  !isPlainTap(response, Notifications?.DEFAULT_ACTION_IDENTIFIER ?? "");

/**
 * Carries out the buttons of the plugin's notifications, pressed while running
 * or the one that opened the app. Takes the query client: the root layout
 * calls it above the provider.
 */
export const useNotificationActions = (queryClient: QueryClient): void => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();

  useEffect(() => {
    const notifications = Notifications;
    if (!notifications || !api) return;

    const carryOut = async (response: Response) => {
      // So a later start or effect run does not do it again.
      notifications.clearLastNotificationResponse();
      try {
        const outcome = await handleNotificationAction(response, api);
        if (!outcome) return;
        toast.success(
          t(
            outcome.done === "paused"
              ? "home.settings.notifications.actions.paused"
              : "home.settings.notifications.actions.muted",
          ),
        );
        // The pause and muted shows have routes of their own, so a switch on
        // its way keeps its change.
        queryClient.setQueryData<MyNotifications>(
          myNotificationsKey(api.basePath, user?.Id),
          (shown) =>
            shown && {
              ...shown,
              pause: outcome.mine.pause,
              mutedShows: outcome.mine.mutedShows,
            },
        );
      } catch {
        toast.error(t("home.settings.notifications.save_failed"));
      }
    };

    const opening = notifications.getLastNotificationResponse();
    if (isButton(opening)) void carryOut(opening);

    const subscription = notifications.addNotificationResponseReceivedListener(
      (response) => {
        if (isButton(response)) void carryOut(response);
      },
    );
    return () => subscription.remove();
  }, [api, queryClient, t, user?.Id]);
};
