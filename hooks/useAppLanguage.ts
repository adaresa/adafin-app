import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Platform } from "react-native";
import i18n from "@/i18n";
import { registerNotificationCategories } from "@/utils/notificationActions";
import { createNotificationChannels } from "@/utils/notificationChannels";
import { invalidateQueriesWhenOnline } from "@/utils/query/networkAwareInvalidate";

type Notifications = Parameters<typeof createNotificationChannels>[0] &
  Parameters<typeof registerNotificationCategories>[0];

/**
 * Shows the app in `language` once settings have hydrated and names the
 * notification channels and buttons in it. `notifications` is not loaded on TV.
 */
export const useAppLanguage = (
  language: string,
  settingsLoaded: boolean,
  queryClient: QueryClient,
  notifications: Notifications | null,
): void => {
  useEffect(() => {
    // Before hydration `settings` holds the defaults.
    if (!settingsLoaded) return;
    const changed = language !== i18n.language;
    void (changed ? i18n.changeLanguage(language) : Promise.resolve()).then(
      () => {
        // Jellyfin 12 answers in the request's language, so cached data is in
        // the old one. Online only: an errored query is dropped from the
        // persisted cache offline mode reads.
        if (changed) void invalidateQueriesWhenOnline(queryClient, {});
        if (Platform.isTV || !notifications) return;
        // Android shows each channel name as it was last given.
        if (Platform.OS === "android") {
          void createNotificationChannels(notifications, (key) => i18n.t(key));
        }
        void registerNotificationCategories(notifications, (key) =>
          i18n.t(key),
        );
      },
    );
  }, [settingsLoaded, language, queryClient, notifications]);
};
