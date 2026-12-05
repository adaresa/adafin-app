import { Platform, requireNativeModule } from "expo-modules-core";
import { Linking } from "react-native";

export interface WifiSsidResult {
  ssid: string | null;
  /** True with a null `ssid`: the OS withholds the name (Android with Location off). */
  connectedToWifi: boolean;
}

// A missing module degrades to null instead of crashing the bundle.
const WifiSsidModule = (() => {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  try {
    return requireNativeModule("WifiSsid");
  } catch {
    return null;
  }
})();

/**
 * iOS needs Location permission and the wifi-info entitlement; Android needs
 * ACCESS_FINE_LOCATION and Location services on.
 */
export async function getSSID(): Promise<WifiSsidResult> {
  if (!WifiSsidModule) {
    return { ssid: null, connectedToWifi: false };
  }
  try {
    return normalize(await WifiSsidModule.getSSID());
  } catch (error) {
    console.error("[WifiSsid] Error getting SSID:", error);
    return { ssid: null, connectedToWifi: false };
  }
}

/** Uses the older CNCopyCurrentNetworkInfo on iOS. */
export function getSSIDSync(): WifiSsidResult {
  if (!WifiSsidModule) {
    return { ssid: null, connectedToWifi: false };
  }
  try {
    return normalize(WifiSsidModule.getSSIDSync());
  } catch (error) {
    console.error("[WifiSsid] Error getting SSID (sync):", error);
    return { ssid: null, connectedToWifi: false };
  }
}

/** Falls back to the app's settings page where there is no native action (iOS). */
export function openLocationSettings(): void {
  try {
    if (WifiSsidModule?.openLocationSettings) {
      WifiSsidModule.openLocationSettings();
      return;
    }
  } catch (error) {
    console.error("[WifiSsid] Error opening location settings:", error);
  }
  Linking.openSettings();
}

// The string branch covers builds that return the older plain string.
function normalize(result: unknown): WifiSsidResult {
  if (typeof result === "string") {
    const ssid = result || null;
    return { ssid, connectedToWifi: ssid !== null };
  }
  if (result && typeof result === "object") {
    const obj = result as { ssid?: string | null; connectedToWifi?: boolean };
    return {
      ssid: obj.ssid ?? null,
      connectedToWifi: Boolean(obj.connectedToWifi),
    };
  }
  return { ssid: null, connectedToWifi: false };
}
