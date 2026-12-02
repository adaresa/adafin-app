import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { isDeviceOnline } from "./connectivity";

/** Whether the device can reach the server right now (`connectivity.ts`). */
export const useDeviceOnline = (): boolean =>
  isDeviceOnline(useNetworkStatus());
