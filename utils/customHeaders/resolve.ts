import { storage } from "@/utils/mmkv";
import {
  getPreviousServers,
  getServerCustomHeaders,
} from "@/utils/secureCredentials";
import { store } from "@/utils/store";
import {
  getIntegrationHeaderConfig,
  resolveIntegrationHeaders,
} from "./integrations";
import { normalizeCustomHeaders } from "./normalize";
import { customHeadersVersionAtom } from "./secureValues";
import type { IntegrationKey } from "./types";
import { isUrlForBaseUrl, normalizeHttpBaseUrl } from "./urlMatching";

// Resolving reads the Keychain per header and every image asks, so answers are
// memoized per customHeadersVersionAtom.
const serverHeaderCache = new Map<string, Record<string, string>>();
const integrationHeaderCache = new Map<string, Record<string, string>>();
let cachedServerAddresses: string[] | null = null;
let cachedVersion: number | null = null;

function withFreshCaches<T>(read: () => T): T {
  const version = store.get(customHeadersVersionAtom);
  if (version !== cachedVersion) {
    serverHeaderCache.clear();
    integrationHeaderCache.clear();
    cachedServerAddresses = null;
    cachedVersion = version;
  }
  return read();
}

export function getJellyfinHeaders(
  serverUrl?: string | null,
): Record<string, string> {
  if (!serverUrl) return {};

  return withFreshCaches(() => {
    const cached = serverHeaderCache.get(serverUrl);
    if (cached) return cached;

    const headers = normalizeCustomHeaders(getServerCustomHeaders(serverUrl));
    serverHeaderCache.set(serverUrl, headers);
    return headers;
  });
}

export function getIntegrationHeaders(
  integrationKey: IntegrationKey,
): Record<string, string> {
  return withFreshCaches(() => {
    // Keyed on the connected server too: switching servers bumps no version.
    const serverUrl = storage.getString("serverUrl");
    const cacheKey = `${integrationKey}\u0000${serverUrl ?? ""}`;
    const cached = integrationHeaderCache.get(cacheKey);
    if (cached) return cached;

    const headers = resolveIntegrationHeaders(
      getIntegrationHeaderConfig(integrationKey),
      () => getJellyfinHeaders(serverUrl),
    );
    integrationHeaderCache.set(cacheKey, headers);
    return headers;
  });
}

// Only for URLs the Jellyfin server serves; undefined (not {}) otherwise.
export function getJellyfinHeadersForUrl(
  url: string | null | undefined,
  serverUrl: string | null | undefined,
): Record<string, string> | undefined {
  if (!url || !serverUrl || !isUrlForBaseUrl(url, serverUrl)) return undefined;

  const headers = getJellyfinHeaders(serverUrl);
  return Object.keys(headers).length > 0 ? headers : undefined;
}

// Any saved server: for screens that show images before a session exists.
function getSavedServerHeadersForUrl(
  url: string,
): Record<string, string> | undefined {
  return withFreshCaches(() => {
    // Most URLs here match nothing (TMDB), so the address list is cached too.
    cachedServerAddresses ??= getPreviousServers().map(
      (server) => server.address,
    );

    const address = cachedServerAddresses.find((candidate) =>
      isUrlForBaseUrl(url, candidate),
    );
    if (!address) return undefined;

    const headers = getJellyfinHeaders(address);
    return Object.keys(headers).length > 0 ? headers : undefined;
  });
}

interface HeadersForUrlOptions {
  jellyfinBaseUrl?: string | null;
  seerrBaseUrl?: string | null;
}

// The most specific match answers: an integration set to "none" sends nothing
// even under the Jellyfin host.
export function getHeadersForUrl(
  url: string | null | undefined,
  { jellyfinBaseUrl, seerrBaseUrl }: HeadersForUrlOptions,
): Record<string, string> | undefined {
  if (!url) return undefined;

  const match = [
    jellyfinBaseUrl
      ? {
          baseUrl: jellyfinBaseUrl,
          getHeaders: () => getJellyfinHeaders(jellyfinBaseUrl),
        }
      : null,
    seerrBaseUrl
      ? {
          baseUrl: seerrBaseUrl,
          getHeaders: () => getIntegrationHeaders("seerr"),
        }
      : null,
  ]
    .filter((candidate) => candidate !== null)
    .filter((candidate) => isUrlForBaseUrl(url, candidate.baseUrl))
    .sort(
      (a, b) =>
        normalizeHttpBaseUrl(b.baseUrl).length -
        normalizeHttpBaseUrl(a.baseUrl).length,
    )[0];

  if (match) {
    const headers = match.getHeaders();
    return Object.keys(headers).length > 0 ? headers : undefined;
  }

  return getSavedServerHeadersForUrl(url);
}
