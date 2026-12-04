import type { PublicSystemInfo } from "@jellyfin/sdk/lib/generated-client";
import { JELLYFIN_PRODUCT_NAME } from "@/constants/Jellyfin";
import {
  normalizeCustomHeaders,
  optionsWithOptionalHeaders,
} from "@/utils/customHeaders";
import {
  checkJellyfinServer,
  PROBE_TIMEOUT_MS,
} from "@/utils/jellyfin/checkServer";
import { writeInfoLog, writeToLog } from "@/utils/log";
import {
  getServerCustomHeaders,
  renameSavedServer,
} from "@/utils/secureCredentials";
import { stripLegacyRoutePrefix } from "@/utils/serverUrl/legacyRoutePrefix";

/** Ends in `/emby` or `/mediabrowser`, which Jellyfin 12 no longer answers. */
export const hasLegacyRoutePrefix = (serverUrl: string): boolean =>
  stripLegacyRoutePrefix(serverUrl) !== serverUrl;

/** The id of the Jellyfin server at `serverUrl`, or null. */
const probeServerId = async (
  serverUrl: string,
  timeoutMs: number,
): Promise<string | null> => {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetch(
      `${serverUrl}/System/Info/Public`,
      optionsWithOptionalHeaders(
        { mode: "cors" as const, signal: abort.signal },
        normalizeCustomHeaders(getServerCustomHeaders(serverUrl)),
      ),
    );
    if (!response.ok) return null;
    const data = (await response.json()) as PublicSystemInfo;
    return data.ProductName === JELLYFIN_PRODUCT_NAME
      ? (data.Id ?? null)
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

// One run per address: two would interleave their keychain writes.
const running = new Map<string, Promise<string | null>>();

interface Options {
  /** Else asked of the saved address, which answers only before Jellyfin 12. */
  expectedServerId?: string | null;
  timeoutMs?: number;
}

const migrate = async (
  serverUrl: string,
  { expectedServerId, timeoutMs = PROBE_TIMEOUT_MS }: Options,
): Promise<string | null> => {
  try {
    const reached = await checkJellyfinServer(serverUrl, undefined, timeoutMs);
    // Only ever moved to its own origin without the prefix, so nothing saved
    // for it leaves that origin.
    if (!reached || reached.url !== stripLegacyRoutePrefix(serverUrl)) {
      return null;
    }

    // A proxy can put two servers on one host, and the saved tokens would
    // follow the address, so the move needs the server's own id as proof.
    const knownId =
      expectedServerId || (await probeServerId(serverUrl, timeoutMs));
    if (!knownId || knownId !== reached.id) {
      writeToLog(
        "WARN",
        knownId
          ? "Server address migration: the root is another server, left alone"
          : "Server address migration: the root could not be told to be the same server, left alone",
      );
      return null;
    }

    await renameSavedServer(serverUrl, reached.url);
    writeInfoLog(
      "Server address migration: moved off the legacy route prefix",
      { from: serverUrl, to: reached.url },
    );
    return reached.url;
  } catch (error) {
    // The address stays; the next launch tries again.
    writeToLog("WARN", "Server address migration failed", {
      error: error instanceof Error ? `${error.name}: ${error.message}` : "",
    });
    return null;
  }
};

/**
 * Moves a server saved under a legacy prefix, with everything saved for it,
 * to its root once that is proven the same server. Resolves to the new
 * address or null; never rejects.
 */
export const migrateLegacyServerAddress = (
  serverUrl: string,
  options: Options = {},
): Promise<string | null> => {
  if (!hasLegacyRoutePrefix(serverUrl)) return Promise.resolve(null);

  const ongoing = running.get(serverUrl);
  if (ongoing) return ongoing;

  const migration = migrate(serverUrl, options).finally(() => {
    running.delete(serverUrl);
  });
  running.set(serverUrl, migration);
  return migration;
};
