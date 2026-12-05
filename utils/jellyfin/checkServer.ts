import type { PublicSystemInfo } from "@jellyfin/sdk/lib/generated-client";
import escapeRegExp from "lodash/escapeRegExp";
import { JELLYFIN_PRODUCT_NAME } from "@/constants/Jellyfin";
import { REDACTED_SERVER } from "@/constants/Logs";
import {
  type CustomHeader,
  normalizeCustomHeaders,
  optionsWithOptionalHeaders,
} from "@/utils/customHeaders";
import { writeInfoLog, writeToLog } from "@/utils/log";
import {
  getServerCustomHeaders,
  updateServerCustomHeaders,
} from "@/utils/secureCredentials";
import { stripLegacyRoutePrefix } from "@/utils/serverUrl/legacyRoutePrefix";

export class ServerTooOldError extends Error {
  constructor() {
    super("Server too old");
    this.name = "ServerTooOldError";
  }
}

export interface CheckedServer {
  /** The URL that answered, including the protocol that worked. */
  url: string;
  name: string;
  /** The server's own id, which stays the same whatever address reaches it. */
  id?: string;
}

/** LAN probes answer near-instantly or never; one must not hang the check. */
export const PROBE_TIMEOUT_MS = 10_000;

/** 10.10 or newer; an unparseable version is not locked out. */
function isSupportedVersion(version?: string | null): boolean {
  const [major, minor] = (version ?? "").split(".").map(Number);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return true;
  return major > 10 || (major === 10 && minor >= 10);
}

const errorText = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/**
 * The host of a schemeless address, read as the probe URL is: no credentials,
 * port or IPv6 brackets. Not parseServerInput, which reads `admin@host` as the
 * host, so the host would stay in the log.
 */
const hostNameOf = (host: string): string => {
  const authority = host.split(/[/\\?#]/)[0];
  return authority
    .slice(authority.lastIndexOf("@") + 1)
    .replace(/:\d*$/, "")
    .replace(/^\[|\]$/g, "");
};

/**
 * A failed probe's error as a log message, host redacted: platform errors
 * name it in their own words. Only the first line, since a certificate error
 * goes on to list the server's names.
 */
function describeProbeFailure(error: unknown, host: string): string {
  const detail = errorText(error).split("\n")[0];
  const hostName = hostNameOf(host);
  return hostName
    ? detail.replace(new RegExp(escapeRegExp(hostName), "gi"), REDACTED_SERVER)
    : detail;
}

/**
 * Probes a typed address and returns the URL that answered. A typed scheme is
 * kept as is; schemeless input tries https, then http. `customHeaders`, even
 * empty, replaces the saved headers once the server answers; omit it to reuse
 * them.
 *
 * @throws ServerTooOldError when the server is reachable but unsupported.
 */
export async function checkJellyfinServer(
  input: string,
  customHeaders?: CustomHeader[],
  probeTimeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<CheckedServer | undefined> {
  const trimmed = input.trim();
  const typedScheme = /^(https?):\/\//i.exec(trimmed)?.[1]?.toLowerCase();
  const host = trimmed.replace(/^https?:\/\//i, "");
  const protocols = typedScheme ? [typedScheme] : ["https", "http"];
  // Jellyfin 12 no longer answers under /emby or /mediabrowser, so the root
  // goes first; the address as typed stays a fallback for a proxy.
  const rootHost = stripLegacyRoutePrefix(host);
  const hosts = rootHost === host ? [host] : [rootHost, host];
  const candidates = protocols.flatMap((protocol) =>
    hosts.map((candidate) => ({
      url: `${protocol}://${candidate}`,
      typedUrl: `${protocol}://${host}`,
    })),
  );
  // The address goes in the entry's data, not the message.
  const typed = { address: trimmed };
  writeInfoLog(
    `Server check: probing via ${protocols.join(", ")} (custom headers: ${
      customHeaders === undefined ? "saved" : customHeaders.length
    })`,
    typed,
  );

  for (const { url, typedUrl } of candidates) {
    const isRoot = url !== typedUrl;
    // A dead HTTPS port on a LAN IP can hang instead of refusing.
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), probeTimeoutMs);
    try {
      // The root borrows the typed address's saved headers, kept if they work.
      const saved = customHeaders ?? getServerCustomHeaders(url);
      const borrowed =
        customHeaders === undefined && isRoot && saved.length === 0;
      const sentHeaders = borrowed ? getServerCustomHeaders(typedUrl) : saved;
      const headers = normalizeCustomHeaders(sentHeaders);
      const response = await fetch(
        `${url}/System/Info/Public`,
        optionsWithOptionalHeaders(
          { mode: "cors" as const, signal: abort.signal },
          headers,
        ),
      );
      if (!response.ok) {
        // WARN: probe failures are routine.
        writeToLog(
          "WARN",
          `Server check: ${url} answered HTTP ${response.status}`,
        );
        continue;
      }

      const data = (await response.json()) as PublicSystemInfo;
      const supported = isSupportedVersion(data.Version);
      // What answers at the root can be another service than the one typed.
      if (
        isRoot &&
        (data.ProductName !== JELLYFIN_PRODUCT_NAME || !supported)
      ) {
        writeToLog("WARN", `Server check: ${url} is not the server typed`, {
          product: data.ProductName,
          version: data.Version,
        });
        continue;
      }
      if (!supported) throw new ServerTooOldError();

      if (customHeaders !== undefined) {
        updateServerCustomHeaders(url, customHeaders);
      } else if (borrowed && sentHeaders.length > 0) {
        updateServerCustomHeaders(url, sentHeaders);
      }
      // The name is often the host again, so it stays out of the message.
      writeInfoLog(`Server check: ${url} OK — v${data.Version}`, {
        name: data.ServerName,
      });
      return { url, name: data.ServerName || "", id: data.Id ?? undefined };
    } catch (e) {
      if (e instanceof ServerTooOldError) throw e;
      // The full error goes in the data, for a user fixing a certificate.
      writeToLog(
        "WARN",
        `Server check: ${url} failed — ${
          abort.signal.aborted
            ? `timed out after ${probeTimeoutMs}ms`
            : describeProbeFailure(e, host)
        }`,
        { error: errorText(e) },
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  // Environmental, not an app defect: local log only.
  writeToLog("WARN", "Server check: no protocol worked", typed);
  return undefined;
}
