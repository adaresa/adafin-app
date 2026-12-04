import { NOTIFICATION_FAMILIES } from "@/constants/Notifications";

// Once a channel exists only the person can change its importance.
export const NOTIFICATION_CHANNELS = [
  {
    id: NOTIFICATION_FAMILIES.newContent,
    nameKey: "home.settings.notifications.channels.new_content",
    important: false,
  },
  {
    id: NOTIFICATION_FAMILIES.requests,
    nameKey: "home.settings.notifications.channels.requests",
    important: false,
  },
  {
    id: NOTIFICATION_FAMILIES.account,
    nameKey: "home.settings.notifications.channels.account",
    important: true,
  },
  {
    id: NOTIFICATION_FAMILIES.serverAlerts,
    nameKey: "home.settings.notifications.channels.server_alerts",
    // Someone signing in or starting to play is among them, many times a day.
    important: false,
  },
] as const;

type ChannelApi = {
  setNotificationChannelAsync: (
    id: string,
    channel: { name: string; importance: number },
  ) => Promise<unknown> | unknown;
  AndroidImportance: { DEFAULT: number; HIGH: number };
};

export const createNotificationChannels = async (
  notifications: ChannelApi,
  t: (key: string) => string,
): Promise<void> => {
  for (const channel of NOTIFICATION_CHANNELS) {
    await notifications.setNotificationChannelAsync(channel.id, {
      name: t(channel.nameKey),
      importance: channel.important
        ? notifications.AndroidImportance.HIGH
        : notifications.AndroidImportance.DEFAULT,
    });
  }
};
