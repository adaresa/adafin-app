import type { PublicSystemInfo } from "@jellyfin/sdk/lib/generated-client";
import escapeRegExp from "lodash/escapeRegExp";
import { JELLYFIN_PRODUCT_NAME } from "@/constants/Jellyfin";
import { REDACTED_SERVER } from "@/constants/Logs";
import {
  type CustomHeader,
  hasHeaders,
  normalizeCustomHeaders,
} from "@/utils/customHeaders";
import { writeInfoLog, writeToLog } from "@/utils/log";
import {
  getServerCustomHeaders,
  updateServerCustomHeaders,
} from "@/utils/secureCredentials";
import { stripLegacyRoutePrefix } from "@/utils/serverUrl/legacyRoutePrefix";
import { fetchProbe } from "@/utils/serverUrl/probes/fetchProbe";

export class ServerTooOldError extends Error {
  constructor() {
    super("Server too old");
    this.name = "ServerTooOldError";
  }
}

/**
 * Thrown when https answered, but not as a usable Jellyfin server, and http was
 * left out because the custom headers would have crossed it in clear text. An
 * https server that is failing does not count: that one is out of reach.
 */
export class HttpNotTriedError extends Error {
  constructor() {
    super("https answered, http not tried");
    this.name = "HttpNotTriedError";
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
 * The headers are secrets: with any set, a schemeless address goes on to http
 * only when https gives no answer at all (refused, timed out, TLS error).
 *
 * @throws ServerTooOldError when the server is reachable but unsupported.
 * @throws HttpNotTriedError when https answered wrong and http was left out.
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

  let httpsAnswered = false;
  // Answered with something other than a failure of its own (a 5xx, or a body
  // that never ends).
  let httpsRefused = false;
  let withHeaders = false;
  for (const { url, typedUrl } of candidates) {
    const isRoot = url !== typedUrl;
    // A dead HTTPS port on a LAN IP can hang instead of refusing.
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), probeTimeoutMs);
    let answered = false;
    let failing = false;
    try {
      // The root borrows the typed address's saved headers, kept if they work.
      const saved = customHeaders ?? getServerCustomHeaders(url);
      const borrowed =
        customHeaders === undefined && isRoot && saved.length === 0;
      const sentHeaders = borrowed ? getServerCustomHeaders(typedUrl) : saved;
      const headers = normalizeCustomHeaders(sentHeaders);
      withHeaders ||= hasHeaders(headers);
      // A typed http:// never stops here: no https probe came before it.
      if (httpsAnswered && withHeaders && url.startsWith("http://")) {
        writeToLog(
          "WARN",
          "Server check: https answered, http not tried with custom headers",
          typed,
        );
        if (httpsRefused) throw new HttpNotTriedError();
        break;
      }
      const response = await fetchProbe(
        `${url}/System/Info/Public`,
        abort.signal,
        headers,
      );
      answered = url.startsWith("https://");
      httpsAnswered ||= answered;
      if (!response.ok) {
        failing = response.status >= 500;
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
      if (e instanceof ServerTooOldError || e instanceof HttpNotTriedError) {
        throw e;
      }
      failing = abort.signal.aborted;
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
      httpsRefused ||= answered && !failing;
    }
  }

  // Environmental, not an app defect: local log only.
  writeToLog("WARN", "Server check: no protocol worked", typed);
  return undefined;
}
