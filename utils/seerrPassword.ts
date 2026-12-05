import * as SecureStore from "expo-secure-store";
import {
  LEGACY_SEERR_PASSWORD_KEY_PREFIX,
  SEERR_PASSWORD_KEY_PREFIX,
} from "@/constants/Seerr";

function seerrPasswordKey(
  serverUrl: string,
  userId: string,
  prefix = SEERR_PASSWORD_KEY_PREFIX,
): string {
  const encoded = btoa(`${serverUrl}:${userId}`).replace(/[^a-zA-Z0-9]/g, "_");
  return `${prefix}${encoded}`;
}

/**
 * Seerr's /auth/jellyfin takes the password, not the token, so it is kept in the
 * secure store (never MMKV), only with `autoLoginSeerr` on, and cleared on logout.
 */
export async function saveSeerrPassword(
  serverUrl: string,
  userId: string,
  password: string,
): Promise<void> {
  await SecureStore.setItemAsync(seerrPasswordKey(serverUrl, userId), password);
  await SecureStore.deleteItemAsync(
    seerrPasswordKey(serverUrl, userId, LEGACY_SEERR_PASSWORD_KEY_PREFIX),
  );
}

export async function getSeerrPassword(
  serverUrl: string,
  userId: string,
): Promise<string | null> {
  const key = seerrPasswordKey(serverUrl, userId);
  const current = await SecureStore.getItemAsync(key);
  if (current !== null) return current;

  // Moved from the old key name on first use.
  const legacyKey = seerrPasswordKey(
    serverUrl,
    userId,
    LEGACY_SEERR_PASSWORD_KEY_PREFIX,
  );
  const legacy = await SecureStore.getItemAsync(legacyKey);
  if (legacy !== null) {
    await SecureStore.setItemAsync(key, legacy);
    await SecureStore.deleteItemAsync(legacyKey);
  }
  return legacy;
}

export async function deleteSeerrPassword(
  serverUrl: string,
  userId: string,
): Promise<void> {
  await SecureStore.deleteItemAsync(seerrPasswordKey(serverUrl, userId));
  await SecureStore.deleteItemAsync(
    seerrPasswordKey(serverUrl, userId, LEGACY_SEERR_PASSWORD_KEY_PREFIX),
  );
}
