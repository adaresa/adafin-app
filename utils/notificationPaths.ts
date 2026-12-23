import { useAtomValue } from "jotai";
import {
  STREAMYFIN_NOTIFICATIONS_PATH,
  STREAMYFIN_PUSH_DEVICE_PATH,
} from "@/constants/Notifications";
import {
  type CapabilitiesCache,
  capabilitiesCacheAtom,
  capabilitiesOf,
} from "@/utils/capabilities/atoms";
import { pluginPath } from "@/utils/capabilities/parse";
import { store } from "@/utils/store";

export interface NotificationPaths {
  /** Takes this phone's push token; its delete adds the device id. */
  device: string;
  /** The person's choices, with the pause, muted shows and awaited titles below it. */
  mine: string;
}

const STREAMYFIN: NotificationPaths = {
  device: STREAMYFIN_PUSH_DEVICE_PATH,
  mine: STREAMYFIN_NOTIFICATIONS_PATH,
};

const pathsIn = (
  cache: CapabilitiesCache,
  basePath: string | undefined,
): NotificationPaths => {
  const feature = capabilitiesOf(cache, basePath)?.notifications;
  const base = feature && basePath && pluginPath(basePath, feature.baseUrl);
  return base ? { device: `${base}/device`, mine: `${base}/mine` } : STREAMYFIN;
};

/** The Adafin plugin's routes where the server offers them, else Streamyfin's plugin's. */
export const notificationPaths = (
  basePath: string | undefined,
): NotificationPaths => pathsIn(store.get(capabilitiesCacheAtom), basePath);

/** Renders again when the server's answer changes the routes. */
export const useNotificationPaths = (
  basePath: string | undefined,
): NotificationPaths =>
  pathsIn(useAtomValue(capabilitiesCacheAtom, { store }), basePath);
