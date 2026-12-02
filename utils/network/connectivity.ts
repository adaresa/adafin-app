/**
 * Whether the device can reach the server right now (M15), as the network
 * status provider tells it. Pure, pinned by `connectivity.test.ts`.
 *
 * Why it exists: the manhwa session stays "ready" after the connection goes
 * (airplane mode) until a request fails, and a cached chapter list keeps
 * answering, so the reader offered steps and downloads for chapters that are
 * not on the device. Screens that must follow the real connection ask this.
 */
import type { ManhwaAccess } from "@/features/manhwa/session/ManhwaSession";

export interface NetworkState {
  /** NetInfo's answer: any network at all. */
  isConnected: boolean;
  /** The last server probe; null while none has answered. */
  serverConnected: boolean | null;
}

/** Online unless the device has no network or the server did not answer. */
export const isDeviceOnline = ({
  isConnected,
  serverConnected,
}: NetworkState): boolean => isConnected && serverConnected !== false;

/**
 * Whether the reader works from the server: a ready session on a device that
 * is online. Otherwise only the downloaded chapters are in reach.
 */
export const readsFromServer = (
  access: ManhwaAccess["state"],
  online: boolean,
): boolean => access === "ready" && online;
