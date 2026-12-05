import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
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

export const getDeviceId = () => {
  const deviceId = storage.getString("deviceId");

  return deviceId || null;
};

/**
 * On Android 12 and older expo-device reads only the Bluetooth name, so a
 * device without one is listed under its model.
 */
export const getDeviceName = (): string =>
  Device.deviceName ?? Device.modelName ?? "unknown";
