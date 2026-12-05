import type React from "react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform } from "react-native";
import { ADAFIN_FEATURES } from "@/constants/Features";
import { getSSID } from "@/modules/wifi-ssid";

export type PermissionStatus =
  | "granted"
  | "denied"
  | "undetermined"
  | "unavailable";

export interface UseWifiSSIDReturn {
  ssid: string | null;
  connectedToWifi: boolean;
  permissionStatus: PermissionStatus;
  requestPermission: () => Promise<boolean>;
  isLoading: boolean;
}

const WifiSsidContext = createContext<UseWifiSSIDReturn | null>(null);

// Not on tvOS, nor while home Wi-Fi switching is off (then expo-location is not linked).
const Location =
  Platform.isTV || !ADAFIN_FEATURES.homeWifiSwitching
    ? null
    : require("expo-location");

const POLL_INTERVAL_MS = 10_000;

function mapLocationStatus(status: number | undefined): PermissionStatus {
  if (!Location) return "unavailable";
  switch (status) {
    case Location.PermissionStatus?.GRANTED:
      return "granted";
    case Location.PermissionStatus?.DENIED:
      return "denied";
    default:
      return "undetermined";
  }
}

interface Props {
  children: ReactNode;
}

/**
 * The current Wi-Fi SSID and its location permission, shared so a permission granted in one
 * place (the network settings) reaches ServerUrlProvider's local/remote switch.
 */
export function WifiSsidProvider({ children }: Props): React.ReactElement {
  const [ssid, setSSID] = useState<string | null>(null);
  const [connectedToWifi, setConnectedToWifi] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>(
    Platform.isTV || !Location ? "unavailable" : "undetermined",
  );
  const [isLoading, setIsLoading] = useState(!Platform.isTV && !!Location);

  const fetchSSID = useCallback(async () => {
    if (Platform.isTV) return;
    const result = await getSSID();
    setSSID(result.ssid);
    setConnectedToWifi(result.connectedToWifi);
  }, []);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.isTV || !Location) {
      setPermissionStatus("unavailable");
      return false;
    }

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      const newStatus = mapLocationStatus(status);
      setPermissionStatus(newStatus);
      return newStatus === "granted";
    } catch {
      setPermissionStatus("unavailable");
      return false;
    }
  }, []);

  // Once on mount; the poll effect below fetches the SSID once permission is granted.
  useEffect(() => {
    if (Platform.isTV || !Location) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    async function initialize() {
      setIsLoading(true);
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        setPermissionStatus(mapLocationStatus(status));
      } catch {
        if (!cancelled) setPermissionStatus("unavailable");
      }
      if (!cancelled) setIsLoading(false);
    }

    initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (Platform.isTV || permissionStatus !== "granted") return;

    fetchSSID();
    const interval = setInterval(fetchSSID, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [permissionStatus, fetchSSID]);

  const value = useMemo(
    () => ({
      ssid,
      connectedToWifi,
      permissionStatus,
      requestPermission,
      isLoading,
    }),
    [ssid, connectedToWifi, permissionStatus, requestPermission, isLoading],
  );

  return (
    <WifiSsidContext.Provider value={value}>
      {children}
    </WifiSsidContext.Provider>
  );
}

export function useWifiSsid(): UseWifiSSIDReturn {
  const context = useContext(WifiSsidContext);
  if (!context) {
    throw new Error("useWifiSsid must be used within WifiSsidProvider");
  }
  return context;
}
