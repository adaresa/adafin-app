// The manhwa session stays "ready" offline until a request fails, so screens
// that must follow the real connection ask this.
import type { ManhwaAccess } from "@/features/manhwa/session/transport";

export interface NetworkState {
  isConnected: boolean;
  /** Null while no probe has answered. */
  serverConnected: boolean | null;
}

export const isDeviceOnline = ({
  isConnected,
  serverConnected,
}: NetworkState): boolean => isConnected && serverConnected !== false;

export const readsFromServer = (
  access: ManhwaAccess["state"],
  online: boolean,
): boolean => access === "ready" && online;
