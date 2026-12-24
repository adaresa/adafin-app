import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { browserName } from "./browserName";
import { storage } from "./mmkv";

export const getOrSetDeviceId = () => {
  const existing = storage.getString("deviceId");
  if (existing) {
    return existing;
  }

  const deviceId = Crypto.randomUUID();
  storage.set("deviceId", deviceId);
  return deviceId;
};

/**
 * On Android 12 and older expo-device reads only the Bluetooth name, so a
 * device without one is listed under its model.
 */
export const getDeviceName = (): string =>
  Platform.OS === "web"
    ? browserName(navigator.userAgent)
    : (Device.deviceName ?? Device.modelName ?? "unknown");
