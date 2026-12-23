import Constants from "expo-constants";
import { Platform } from "react-native";

/** Where Adafin's plugin forgets a phone, also while it offers no notifications. */
export const ADAFIN_PUSH_DEVICE_PATH = "/adafin/v1/notifications/device";

/** Streamyfin's plugin, for a server without Adafin's: see `utils/notificationPaths.ts`. */
export const STREAMYFIN_PUSH_DEVICE_PATH = "/Streamyfin/device";
export const STREAMYFIN_NOTIFICATIONS_PATH =
  "/Streamyfin/v1/notifications/mine";

/** Created by _layout. */
export const DOWNLOAD_NOTIFICATION_CHANNEL = "downloads";

export const ITEM_ADDED_EVENT = "itemAdded";
export const AWAITED_TITLE_EVENT = "awaitedTitle";
export const MY_NOTIFICATIONS_QUERY = "myNotifications";

/** Opened by Settings and the iOS Settings link. */
export const NOTIFICATIONS_SETTINGS_ROUTE = "/settings/notifications/page";

/**
 * expo-background-task reads minutes. 15 is the shortest Android's WorkManager
 * allows; iOS treats it as a minimum and picks its own moment.
 */
export const SESSIONS_TASK_INTERVAL_MINUTES = 15;

/** A registration restarts the schedule on Android, so it reruns only on change. */
export const SESSIONS_TASK_INTERVAL_KEY = "sessionsTaskIntervalMinutes";

/** From `app.json`; `bun run guards` rejects upstream's project id anywhere. */
export const EXPO_PROJECT_ID: string | undefined =
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

export const PERMISSION_ASKED_KEY = "hasAskedForNotificationPermission";

/** The last one links the iOS Settings to the app's Notifications screen. */
export const NOTIFICATION_PERMISSIONS = {
  ios: {
    allowAlert: true,
    allowBadge: true,
    allowSound: true,
    provideAppNotificationSettings: true,
  },
};

export const SETTINGS_LINK_ASKED_KEY = "hasAskedForNotificationSettingsLink";

/** Hours; null is until turned back on. */
export const PAUSE_HOURS = [1, 8, 24, null] as const;
export const ACTION_PAUSE_HOURS = 8;

/**
 * Sent with the registration: a message to an Android channel the device never
 * created is not shown. Bump a number when the set changes.
 */
export const NOTIFICATION_CAPABILITIES = {
  channels: Platform.OS === "android" ? 1 : 0,
  categories: 1,
} as const;

/** Each is an Android channel of the same id. */
export const NOTIFICATION_FAMILIES = {
  newContent: "new-content",
  requests: "requests",
  account: "account",
  serverAlerts: "server-alerts",
} as const;

/** With or without dashes: the only show id a button acts on. */
export const ITEM_ID =
  /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const NOTIFICATION_ACTIONS = {
  pause: "pause",
  muteShow: "muteShow",
} as const;

/** expo-notifications category ids have neither `:` nor `-`. */
export const NOTIFICATION_CATEGORIES = {
  episode: [NOTIFICATION_ACTIONS.pause, NOTIFICATION_ACTIONS.muteShow],
  general: [NOTIFICATION_ACTIONS.pause],
} as const;

export const ANDROID_NOTIFICATION_SETTINGS = {
  action: "android.settings.APP_NOTIFICATION_SETTINGS",
  packageExtra: "android.provider.extra.APP_PACKAGE",
} as const;

/** Writes run one after another, so one never answered would hold the rest. */
export const PUSH_REGISTRATION_TIMEOUT_MS = 15_000;

/** A server whose plugin has no device route is asked again after a day. */
export const PUSH_ROUTE_RETRY_MS = 24 * 60 * 60 * 1000;

/** Online, and not for a missing route. */
export const PLUGIN_READ_RETRIES = 2;

/**
 * The plugin's `AwaitedTitles.MostAwaited` and `LongestTitle`. A 400 for one
 * more than the most means the list is full; any other 400 is a bad title.
 */
export const MOST_AWAITED_TITLES = 1000;
export const LONGEST_AWAITED_TITLE = 300;
