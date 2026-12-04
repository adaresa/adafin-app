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
 * The address a saved account signs in at. A pending session end is waited for
 * first, or it would end the new session too. A server saved under /emby or
 * /mediabrowser moves to its root, which Jellyfin 12 needs.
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
 * Drops the previous account's cache, plugin sign-ins and Seerr session. Other
 * plugin settings stay until the refresh replaces them: a tab that goes and
 * comes back takes the app down on Apple TV. Seerr is not awaited, or the old
 * account's Seerr sign-in could finish and hand its session over again.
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
