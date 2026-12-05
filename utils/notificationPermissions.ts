import {
  NOTIFICATION_PERMISSIONS,
  SETTINGS_LINK_ASKED_KEY,
} from "@/constants/Notifications";
import { writeToLog } from "@/utils/log";

type PermissionApi = {
  requestPermissionsAsync: (
    permissions: typeof NOTIFICATION_PERMISSIONS,
  ) => Promise<unknown>;
};

type Store = {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
};

/**
 * Asking again shows nothing once answered but adds the iOS Settings link for
 * people who said yes before the app offered it. Never throws.
 */
export const offerSettingsLinkOnce = async (
  notifications: PermissionApi,
  store: Store,
): Promise<void> => {
  if (store.getString(SETTINGS_LINK_ASKED_KEY) === "true") return;
  try {
    await notifications.requestPermissionsAsync(NOTIFICATION_PERMISSIONS);
  } catch (error) {
    // Not stored as asked, so the next start tries again.
    writeToLog("WARN", "Asking iOS for the notification settings link failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return;
  }
  store.set(SETTINGS_LINK_ASKED_KEY, "true");
};
