import type { QueryClient } from "@tanstack/react-query";
import { sessionEndsSettled } from "@/utils/jellyfin/endSession";
import { migrateLegacyServerAddress } from "@/utils/jellyfin/legacyServerAddress";
import { storage } from "@/utils/mmkv";
import {
  addAccountToServer,
  type ServerCredential,
} from "@/utils/secureCredentials";
import { logSeerrClearFailure } from "./signInErrors";

/**
 * The address a saved account signs in at. An end still on its way would end
 * the new session too, so it is waited for before the move, which takes the
 * custom headers it goes out with. A server saved under /emby or /mediabrowser
 * moves to its root while the saved address still answers and can vouch for
 * it: on Jellyfin 12 it answers nothing.
 */
export async function savedAccountAddress(
  savedServerUrl: string,
): Promise<string> {
  await sessionEndsSettled(savedServerUrl);
  return (await migrateLegacyServerAddress(savedServerUrl)) ?? savedServerUrl;
}

/** Once moved, on both addresses: a sign-out during the move files its end under the saved one. */
export function sessionEndsSettledOnBoth(
  savedServerUrl: string,
  serverUrl: string,
) {
  return Promise.all([
    sessionEndsSettled(savedServerUrl),
    sessionEndsSettled(serverUrl),
  ]);
}

/**
 * Drops what the previous account left: its cache, the plugin sign-ins and its
 * Seerr session. Its other plugin settings stay until the sign-in's refresh
 * replaces them in one write: cleared now, a tab they turn on would go and come
 * back, which takes the app down on Apple TV. Seerr is not awaited: what it
 * clears is gone before it returns, and waiting would let the previous
 * account's Seerr sign-in finish and hand its session over again.
 */
export function forgetPreviousAccount(
  queryClient: QueryClient,
  forgetPluginSignIns: () => void,
  clearAllSeerrData: () => Promise<void>,
): void {
  queryClient.clear();
  storage.remove("REACT_QUERY_OFFLINE_CACHE");
  forgetPluginSignIns();
  clearAllSeerrData().catch(logSeerrClearFailure);
}

/** Lists the account again when its picture changed on the server. */
export function refreshSavedAccountImage(
  serverUrl: string,
  credential: ServerCredential,
  primaryImageTag: string | null | undefined,
): void {
  if (primaryImageTag === credential.primaryImageTag) return;
  addAccountToServer(serverUrl, credential.serverName, {
    userId: credential.userId,
    username: credential.username,
    securityType: credential.securityType,
    savedAt: credential.savedAt,
    primaryImageTag: primaryImageTag ?? undefined,
  });
}
