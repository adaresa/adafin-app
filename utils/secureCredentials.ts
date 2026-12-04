import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import {
  bumpCustomHeadersVersion,
  deleteSecureCustomHeaderValues,
  recreateLegacySecureValues,
  resolveCustomHeaderValues,
  secureCustomHeaderMetadata,
} from "./customHeaders/secureValues";
import type { CustomHeader } from "./customHeaders/types";
import { writeErrorLog } from "./log";
import { storage } from "./mmkv";
import {
  deleteSeerrPassword,
  getSeerrPassword,
  saveSeerrPassword,
} from "./seerrPassword";

const CREDENTIAL_KEY_PREFIX = "credential_";
const MULTI_ACCOUNT_MIGRATED_KEY = "multiAccountMigrated";

export type AccountSecurityType = "none" | "pin" | "password";

/** One account's credential, in secure storage. */
export interface ServerCredential {
  serverUrl: string;
  serverName: string;
  token: string;
  userId: string;
  username: string;
  savedAt: number;
  securityType: AccountSecurityType;
  pinHash?: string;
  primaryImageTag?: string;
}

/** The account as the saved-server list shows it, in MMKV. */
export interface SavedServerAccount {
  userId: string;
  username: string;
  securityType: AccountSecurityType;
  savedAt: number;
  primaryImageTag?: string;
}

/** Switches to the local address on the home Wi-Fi. */
export interface LocalNetworkConfig {
  localUrl: string;
  homeWifiSSIDs: string[];
  enabled: boolean;
}

export interface SavedServer {
  address: string;
  name?: string;
  accounts: SavedServerAccount[];
  localNetworkConfig?: LocalNetworkConfig;
  /** Proxy auth headers for this server; values live in SecureStore. */
  customHeaders?: CustomHeader[];
}

// The single-account format, read only by migrateToMultiAccount.
interface LegacySavedServer {
  address: string;
  name?: string;
  hasCredentials?: boolean;
  username?: string;
}

interface LegacyServerCredential {
  serverUrl: string;
  serverName: string;
  token: string;
  userId: string;
  username: string;
  savedAt: number;
}

/** The single-account key, read only by the migration. */
function serverUrlToKey(serverUrl: string): string {
  const encoded = btoa(serverUrl).replace(/[^a-zA-Z0-9]/g, "_");
  return `${CREDENTIAL_KEY_PREFIX}${encoded}`;
}

export function credentialKey(serverUrl: string, userId: string): string {
  const combined = `${serverUrl}:${userId}`;
  const encoded = btoa(combined).replace(/[^a-zA-Z0-9]/g, "_");
  return `${CREDENTIAL_KEY_PREFIX}${encoded}`;
}

export async function hashPIN(pin: string): Promise<string> {
  return await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    pin,
  );
}

export async function verifyAccountPIN(
  serverUrl: string,
  userId: string,
  pin: string,
): Promise<boolean> {
  const credential = await getAccountCredential(serverUrl, userId);
  if (!credential?.pinHash) return false;
  const inputHash = await hashPIN(pin);
  return inputHash === credential.pinHash;
}

export async function saveAccountCredential(
  credential: ServerCredential,
): Promise<void> {
  const key = credentialKey(credential.serverUrl, credential.userId);
  await SecureStore.setItemAsync(key, JSON.stringify(credential));

  addAccountToServer(credential.serverUrl, credential.serverName, {
    userId: credential.userId,
    username: credential.username,
    securityType: credential.securityType,
    savedAt: credential.savedAt,
    primaryImageTag: credential.primaryImageTag,
  });
}

export async function getAccountCredential(
  serverUrl: string,
  userId: string,
): Promise<ServerCredential | null> {
  const key = credentialKey(serverUrl, userId);
  const stored = await SecureStore.getItemAsync(key);

  if (stored) {
    try {
      return JSON.parse(stored) as ServerCredential;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * The credential a saved account signs in with, or null once an account with
 * none is forgotten. The list and the credentials are two stores, and an
 * account can be listed with nothing behind it (REACT-NATIVE-2K, tvOS); it
 * comes off the list as a rejected token does, and signing in puts it back.
 */
export async function getCredentialOrForgetAccount(
  serverUrl: string,
  userId: string,
): Promise<ServerCredential | null> {
  const credential = await getAccountCredential(serverUrl, userId);
  if (credential) return credential;
  await deleteAccountCredential(serverUrl, userId);
  return null;
}

export async function deleteAccountCredential(
  serverUrl: string,
  userId: string,
): Promise<void> {
  const key = credentialKey(serverUrl, userId);
  await SecureStore.deleteItemAsync(key);

  // The Seerr password must not outlive the credential it belongs to.
  await deleteSeerrPassword(serverUrl, userId);

  removeAccountFromServer(serverUrl, userId);
}

/** Adds or replaces the account in its server's list, adding the server when missing. */
export function addAccountToServer(
  serverUrl: string,
  serverName: string,
  account: SavedServerAccount,
): void {
  const previousServers = getPreviousServers();
  let serverFound = false;

  const updatedServers = previousServers.map((server) => {
    if (server.address === serverUrl) {
      serverFound = true;
      const existingIndex = server.accounts.findIndex(
        (a) => a.userId === account.userId,
      );
      if (existingIndex >= 0) {
        const updatedAccounts = [...server.accounts];
        updatedAccounts[existingIndex] = account;
        return {
          ...server,
          name: serverName || server.name,
          accounts: updatedAccounts,
        };
      }
      return {
        ...server,
        name: serverName || server.name,
        accounts: [...server.accounts, account],
      };
    }
    return server;
  });

  if (!serverFound) {
    updatedServers.push({
      address: serverUrl,
      name: serverName,
      accounts: [account],
    });
  }

  storage.set("previousServers", JSON.stringify(updatedServers));
}

function removeAccountFromServer(serverUrl: string, userId: string): void {
  const previousServers = getPreviousServers();

  const updatedServers = previousServers.map((server) => {
    if (server.address === serverUrl) {
      return {
        ...server,
        accounts: server.accounts.filter((a) => a.userId !== userId),
      };
    }
    return server;
  });

  storage.set("previousServers", JSON.stringify(updatedServers));
}

export function getPreviousServers(): SavedServer[] {
  const stored = storage.getString("previousServers");
  if (stored) {
    try {
      return JSON.parse(stored) as SavedServer[];
    } catch {
      return [];
    }
  }
  return [];
}

/** Forgets a server with its accounts' credentials and header values. */
export async function removeServerFromList(serverUrl: string): Promise<void> {
  const servers = getPreviousServers();
  const server = servers.find((s) => s.address === serverUrl);

  if (server) {
    for (const account of server.accounts) {
      const key = credentialKey(serverUrl, account.userId);
      await SecureStore.deleteItemAsync(key);
    }
    deleteSecureCustomHeaderValues(server.customHeaders ?? []);
  }

  const filtered = servers.filter((s) => s.address !== serverUrl);
  storage.set("previousServers", JSON.stringify(filtered));
  // The header values are gone; anything caching them has to re-read.
  bumpCustomHeadersVersion();
}

/** Lists a server with no accounts yet, as it is picked to sign in to. */
export function addServerToList(serverUrl: string, serverName?: string): void {
  const servers = getPreviousServers();
  const existing = servers.find((s) => s.address === serverUrl);

  if (existing) {
    if (serverName) {
      const updated = servers.map((s) =>
        s.address === serverUrl ? { ...s, name: serverName } : s,
      );
      storage.set("previousServers", JSON.stringify(updated));
    }
    return;
  }

  const newServer: SavedServer = {
    address: serverUrl,
    name: serverName,
    accounts: [],
  };

  // The ten most recent.
  const updatedServers = [newServer, ...servers].slice(0, 10);
  storage.set("previousServers", JSON.stringify(updatedServers));
}

export function updateServerLocalConfig(
  serverUrl: string,
  config: LocalNetworkConfig | undefined,
): void {
  const servers = getPreviousServers();
  const updatedServers = servers.map((server) => {
    if (server.address === serverUrl) {
      return {
        ...server,
        localNetworkConfig: config,
      };
    }
    return server;
  });
  storage.set("previousServers", JSON.stringify(updatedServers));
}

export function getServerLocalConfig(
  serverUrl: string,
): LocalNetworkConfig | undefined {
  const servers = getPreviousServers();
  const server = servers.find((s) => s.address === serverUrl);
  return server?.localNetworkConfig;
}

/**
 * Replaces a server's proxy headers: the values go to SecureStore, only names
 * and keys to MMKV. Creates the entry when missing, since headers are set
 * during login, before the server has accounts.
 */
export function updateServerCustomHeaders(
  serverUrl: string,
  headers: CustomHeader[],
): void {
  const servers = getPreviousServers();
  const existingIndex = servers.findIndex((s) => s.address === serverUrl);
  const previousHeaders =
    existingIndex >= 0 ? (servers[existingIndex].customHeaders ?? []) : [];

  // `headers` carries the values as typed; re-read from SecureStore, the
  // previous secret would come back and the edit be lost.
  const customHeaders = secureCustomHeaderMetadata(
    `server:${serverUrl}`,
    headers,
    previousHeaders,
  );

  if (existingIndex >= 0) {
    servers[existingIndex] = { ...servers[existingIndex], customHeaders };
  } else {
    // Same placement and cap as addServerToList.
    servers.unshift({ address: serverUrl, accounts: [], customHeaders });
    servers.splice(10);
  }

  storage.set("previousServers", JSON.stringify(servers));
  bumpCustomHeadersVersion();
}

/** A server's proxy headers with their SecureStore values filled in. */
export function getServerCustomHeaders(serverUrl: string): CustomHeader[] {
  const servers = getPreviousServers();
  const server = servers.find((s) => s.address === serverUrl);
  // Never writes: it runs during render (every <Image> resolves its headers
  // through it).
  return resolveCustomHeaderValues(server?.customHeaders ?? []);
}

/**
 * The credential an account saved under both addresses keeps: the fresher
 * token, and the stricter protection, so a move never takes a PIN or password
 * prompt off an account.
 */
function mergeCredentials(
  moving: ServerCredential,
  present: ServerCredential | null,
  to: string,
): ServerCredential {
  if (!present) return { ...moving, serverUrl: to };

  const [fresher, other] =
    present.savedAt < moving.savedAt ? [moving, present] : [present, moving];
  const guard =
    fresher.securityType === "none" && other.securityType !== "none"
      ? other
      : fresher;
  return {
    ...fresher,
    serverUrl: to,
    securityType: guard.securityType,
    pinHash: guard.pinHash,
  };
}

/**
 * Copies an account's keychain items (credential with its protection, Seerr
 * password) to another address. The old ones stay: until the list names the
 * new address, saved logins are looked up under the old. Resolves to the
 * credential now at the new address, or null.
 */
async function copyAccountSecrets(
  from: string,
  to: string,
  userId: string,
): Promise<ServerCredential | null> {
  const moving = await getAccountCredential(from, userId);
  let kept = await getAccountCredential(to, userId);
  if (moving) {
    kept = mergeCredentials(moving, kept, to);
    await SecureStore.setItemAsync(
      credentialKey(to, userId),
      JSON.stringify(kept),
    );
  }

  const password = await getSeerrPassword(from, userId);
  if (password !== null && (await getSeerrPassword(to, userId)) === null) {
    await saveSeerrPassword(to, userId, password);
  }
  return kept;
}

/**
 * Removes what `copyAccountSecrets` left under the old address. A refusal
 * leaves an item nothing reads, and does not undo a move already done.
 */
async function removeAccountSecrets(
  from: string,
  userId: string,
): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(credentialKey(from, userId)),
    deleteSeerrPassword(from, userId),
  ]);
}

/**
 * One entry per user, the more recently saved. Its protection comes from the
 * credential the account ended up with: the sign-in screen asks for a PIN or
 * password by the list, so a disagreement could skip the prompt.
 */
function mergeAccounts(
  moved: SavedServerAccount[],
  present: SavedServerAccount[],
  credentials: Map<string, ServerCredential>,
): SavedServerAccount[] {
  const byUser = new Map(present.map((account) => [account.userId, account]));
  for (const account of moved) {
    const existing = byUser.get(account.userId);
    if (!existing || existing.savedAt < account.savedAt) {
      byUser.set(account.userId, account);
    }
  }
  return [...byUser.values()].map((account) => {
    const credential = credentials.get(account.userId);
    return credential
      ? { ...account, securityType: credential.securityType }
      : account;
  });
}

/**
 * Moves a saved server to another spelling of its address: accounts and their
 * keychain items, local network config and custom headers, merged with what
 * the new address has. Copy, write the list, then empty the old address: a run
 * cut short before the write leaves the old entry whole, and the next run
 * moves it again.
 */
export async function renameSavedServer(
  from: string,
  to: string,
): Promise<void> {
  if (from === to) return;
  const source = getPreviousServers().find((s) => s.address === from);
  if (!source) return;

  const credentials = new Map<string, ServerCredential>();
  for (const account of source.accounts) {
    const kept = await copyAccountSecrets(from, to, account.userId);
    if (kept) credentials.set(account.userId, kept);
  }

  // Header values are keyed by the address, so they are written again.
  const sourceHeaders = getServerCustomHeaders(from);
  if (sourceHeaders.length > 0 && getServerCustomHeaders(to).length === 0) {
    updateServerCustomHeaders(to, sourceHeaders);
  }

  const servers = getPreviousServers();
  const target = servers.find((s) => s.address === to);
  const merged: SavedServer = {
    address: to,
    name: target?.name ?? source.name,
    accounts: mergeAccounts(
      source.accounts,
      target?.accounts ?? [],
      credentials,
    ),
    localNetworkConfig: target?.localNetworkConfig ?? source.localNetworkConfig,
    customHeaders: target?.customHeaders,
  };
  // In the place of the old entry, so the list keeps its order.
  const updated = servers.flatMap((server) => {
    if (server.address === from) return [merged];
    return server.address === to ? [] : [server];
  });
  storage.set("previousServers", JSON.stringify(updated));

  for (const account of source.accounts) {
    await removeAccountSecrets(from, account.userId);
  }
  deleteSecureCustomHeaderValues(source.customHeaders ?? []);
  bumpCustomHeadersVersion();
}

/**
 * Moves header values an earlier build stored to items readable while the
 * phone is locked (`recreateLegacySecureValues`). At startup; on a locked
 * phone it does nothing and the next launch tries again.
 */
export function makeServerHeadersReadableWhileLocked(): void {
  try {
    const replaced: CustomHeader[] = [];
    const servers = getPreviousServers().map((server) => {
      const moved = recreateLegacySecureValues(
        `server:${server.address}`,
        server.customHeaders ?? [],
      );
      if (!moved) return server;

      replaced.push(...moved.replaced);
      return { ...server, customHeaders: moved.headers };
    });
    if (replaced.length === 0) return;

    storage.set("previousServers", JSON.stringify(servers));
    deleteSecureCustomHeaderValues(replaced);
  } catch (error) {
    writeErrorLog("Moving the server header values failed", error);
  }
}

/** The single-account format to the multi-account one, once, at startup. */
export async function migrateToMultiAccount(): Promise<void> {
  if (storage.getBoolean(MULTI_ACCOUNT_MIGRATED_KEY)) {
    return;
  }

  const stored = storage.getString("previousServers");
  if (!stored) {
    storage.set(MULTI_ACCOUNT_MIGRATED_KEY, true);
    return;
  }

  try {
    const servers = JSON.parse(stored);

    if (servers.length > 0 && Array.isArray(servers[0].accounts)) {
      storage.set(MULTI_ACCOUNT_MIGRATED_KEY, true);
      return;
    }

    const migratedServers: SavedServer[] = [];

    for (const legacyServer of servers as LegacySavedServer[]) {
      const newServer: SavedServer = {
        address: legacyServer.address,
        name: legacyServer.name,
        accounts: [],
      };

      if (legacyServer.hasCredentials) {
        const legacyKey = serverUrlToKey(legacyServer.address);
        const storedCred = await SecureStore.getItemAsync(legacyKey);

        if (storedCred) {
          try {
            const legacyCred = JSON.parse(storedCred) as LegacyServerCredential;

            const newCredential: ServerCredential = {
              ...legacyCred,
              securityType: "none", // Existing accounts get no protection (preserve quick-login)
            };

            const newKey = credentialKey(
              legacyServer.address,
              legacyCred.userId,
            );
            await SecureStore.setItemAsync(
              newKey,
              JSON.stringify(newCredential),
            );

            await SecureStore.deleteItemAsync(legacyKey);

            newServer.accounts.push({
              userId: legacyCred.userId,
              username: legacyCred.username,
              securityType: "none",
              savedAt: legacyCred.savedAt,
            });
          } catch {
            // Skip invalid credentials
          }
        }
      }

      migratedServers.push(newServer);
    }

    storage.set("previousServers", JSON.stringify(migratedServers));
    storage.set(MULTI_ACCOUNT_MIGRATED_KEY, true);
  } catch (error) {
    // Resetting destroys the saved server list, so never silently.
    writeErrorLog(
      "Saved-servers migration failed; resetting previousServers",
      error,
    );
    storage.set("previousServers", "[]");
    storage.set(MULTI_ACCOUNT_MIGRATED_KEY, true);
  }
}

/** After a password sign-in to a saved account: its new token and picture. */
export async function updateAccountToken(
  serverUrl: string,
  userId: string,
  newToken: string,
  primaryImageTag?: string,
): Promise<void> {
  const credential = await getAccountCredential(serverUrl, userId);
  if (credential) {
    credential.token = newToken;
    credential.savedAt = Date.now();
    if (primaryImageTag !== undefined) {
      credential.primaryImageTag = primaryImageTag;
    }
    const key = credentialKey(serverUrl, userId);
    await SecureStore.setItemAsync(key, JSON.stringify(credential));

    addAccountToServer(serverUrl, credential.serverName, {
      userId: credential.userId,
      username: credential.username,
      securityType: credential.securityType,
      savedAt: credential.savedAt,
      primaryImageTag: credential.primaryImageTag,
    });
  }
}
