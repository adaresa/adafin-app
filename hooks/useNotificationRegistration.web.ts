import type { ExpoPushToken } from "expo-notifications/build/Tokens.types";

/** Notifications go to phones; a browser asks for no permission. */
export const useNotificationRegistration = (): ExpoPushToken | undefined =>
  undefined;
