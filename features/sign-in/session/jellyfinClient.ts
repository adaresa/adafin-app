import { Jellyfin } from "@jellyfin/sdk";
import { useState } from "react";
import { Platform } from "react-native";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import { getDeviceName, getOrSetDeviceId } from "@/utils/device";
import { APP_VERSION } from "@/utils/version";

/** The SDK client and this device's id, made once, in render, so a cold start needs no effect. */
export function useJellyfinClient() {
  const [jellyfin] = useState<Jellyfin | undefined>(() => {
    try {
      const id = getOrSetDeviceId();
      const deviceName = getDeviceName();
      return new Jellyfin({
        clientInfo: { name: ADAFIN_CLIENT_NAME, version: APP_VERSION },
        deviceInfo: {
          name: deviceName,
          id,
        },
      });
    } catch (e) {
      console.error("Failed to initialize Jellyfin synchronously in state:", e);
      return undefined;
    }
  });
  const [deviceId] = useState<string | undefined>(() => {
    try {
      return getOrSetDeviceId();
    } catch {
      return undefined;
    }
  });
  return { jellyfin, deviceId };
}

/** The MediaBrowser authorization header Quick Connect sends before there is a token. */
export function authorizationHeaders(
  deviceId: string | undefined,
): Record<string, string> {
  if (!deviceId) return {};
  const device = Platform.select({
    android: "Android",
    web: `"${getDeviceName()}"`,
    default: "iOS",
  });
  return {
    authorization: `MediaBrowser Client="${ADAFIN_CLIENT_NAME}", Device=${device}, DeviceId="${deviceId}", Version="${APP_VERSION}"`,
  };
}
