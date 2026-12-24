import type { Jellyfin } from "@jellyfin/sdk";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import axios from "axios";
import { SIGN_OUT_SESSION_END_TIMEOUT_MS } from "@/constants/Jellyfin";
import {
  getJellyfinHeaders,
  normalizeHttpBaseUrl,
} from "@/utils/customHeaders";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import {
  getAccountCredential,
  getPreviousServers,
} from "@/utils/secureCredentials";

interface SessionToEnd {
  jellyfin: Jellyfin;
  /** The address the session runs on, which can be the local one. */
  serverUrl: string;
  token: string;
  userId?: string;
  /**
   * The server's proxy headers, read before they are deleted along with the
   * server: the request otherwise reads them as it goes out.
   */
  headers?: Record<string, string>;
}

// Session ends in flight, by address: a sign-in waits for its server's.
const ending = new Map<string, Promise<void>>();

/** The address plus each saved server's address and local address it matches. */
function addressesOf(url: string): string[] {
  const address = keyOf(url);
  const addresses = new Set([address]);
  for (const server of getPreviousServers()) {
    const local = server.localNetworkConfig?.localUrl;
    const own = local
      ? [keyOf(server.address), keyOf(local)]
      : [keyOf(server.address)];
    if (own.includes(address)) for (const key of own) addresses.add(key);
  }
  return [...addresses];
}

// Parsing drops a default port and lowercases the host: one spelling each.
function keyOf(url: string): string {
  const address = normalizeHttpBaseUrl(url);
  try {
    const parsed = new URL(address);
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return address;
  }
}

/**
 * Whether a saved account signs in again with this token (no protection or a
 * PIN; a password gets a new one). Checked under every saved address.
 */
async function savedAccountSignsInWith(
  userId: string,
  token: string,
): Promise<boolean> {
  for (const server of getPreviousServers()) {
    if (!server.accounts?.some((account) => account.userId === userId)) {
      continue;
    }
    const saved = await getAccountCredential(server.address, userId);
    if (saved?.token === token && saved.securityType !== "password") {
      return true;
    }
  }
  return false;
}

/**
 * Ends a signed-out session on the server so its token stops working, unless
 * a saved account signs in again with it. Never throws: the device sign-out
 * already happened.
 */
export async function endSessionOnServer({
  jellyfin,
  serverUrl,
  token,
  userId,
  headers,
}: SessionToEnd): Promise<void> {
  try {
    if (userId && (await savedAccountSignsInWith(userId, token))) return;

    // Its own api: the session's answers a 401 by signing out the current one.
    const api = createApiWithCustomHeaders(jellyfin, serverUrl, token);
    await getSessionApi(api).reportSessionEnded({
      timeout: SIGN_OUT_SESSION_END_TIMEOUT_MS,
      headers,
    });
    writeInfoLog("Ended the session on the server");
  } catch (error) {
    const status = axios.isAxiosError(error)
      ? error.response?.status
      : undefined;
    if (status === 401) {
      writeInfoLog("The session was already ended on the server");
      return;
    }
    // The status alone: an axios error carries the request, token included.
    const reason = status
      ? `HTTP ${status}`
      : axios.isAxiosError(error)
        ? (error.code ?? "no response")
        : error instanceof Error
          ? error.message
          : "unknown error";
    writeErrorLog(`Failed to end the session on the server: ${reason}`);
  }
}

/** The server's proxy headers now, or none when the keychain refuses: the end is filed anyway. */
export function proxyHeadersNow(
  serverUrl: string,
): Record<string, string> | undefined {
  try {
    return getJellyfinHeaders(serverUrl);
  } catch {
    return undefined;
  }
}

/** Ends the session once `after` settles, without holding up the sign-out. */
export function endSessionOnServerAfter(
  after: Promise<unknown>,
  session: SessionToEnd,
): void {
  const addresses = addressesOf(session.serverUrl);
  // Read as it is filed: the server can be removed before the end goes, its
  // proxy headers with it, and a gateway in front of it refuses the end then.
  const headers = session.headers ?? proxyHeadersNow(session.serverUrl);
  const end = () => endSessionOnServer({ ...session, headers });
  const settled = Promise.all([
    ...addresses.map((address) => ending.get(address)),
    after.then(end, end),
  ]).then(() => undefined);
  for (const address of addresses) ending.set(address, settled);
  void settled.then(() => {
    for (const address of addresses) {
      if (ending.get(address) === settled) ending.delete(address);
    }
  });
}

/**
 * Settles once this server's queued session ends have. Ending one ends every
 * session of the device, so a sign-in waits or its new session would go too.
 */
export async function sessionEndsSettled(serverUrl: string): Promise<void> {
  // Read again after each wait: an end filed meanwhile takes the place of the
  // one waited for, and would otherwise go out after the sign-in.
  for (;;) {
    const pending = addressesOf(serverUrl).flatMap((address) => {
      const end = ending.get(address);
      return end ? [end] : [];
    });
    if (pending.length === 0) return;
    await Promise.all(pending);
  }
}
