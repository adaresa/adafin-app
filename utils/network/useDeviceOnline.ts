import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { isDeviceOnline } from "./connectivity";

export const useDeviceOnline = (): boolean =>
  isDeviceOnline(useNetworkStatus());
