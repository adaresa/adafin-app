/**
 * Reading a server's Adafin capability document (app-v1-spec §1.2).
 *
 * Pure: no storage, no network. The rules, in one place:
 * - 404 (or 410), a body that is not JSON, or a missing or unknown `schema`
 *   means the server has no Adafin extras: video only, as Streamyfin.
 * - Any other failure (network, 5xx, other errors) is transient: the caller
 *   keeps its last cached answer, so a bridge restart never hides a tab.
 * - Relative paths resolve against the document's own URL (RFC 3986).
 * - Unknown features and fields are ignored.
 * - A feature at a newer major API than this app speaks is hidden, and
 *   flagged so the app can ask for an update.
 */
import {
  CAPABILITIES_PATH,
  CAPABILITIES_SCHEMA,
  HOME_FEED_API_VERSION,
  MANHWA_API_VERSION,
  MANHWA_CONCURRENCY_DEFAULT,
  MANHWA_CONCURRENCY_MAX,
  MANHWA_CONCURRENCY_MIN,
  MANHWA_REQUESTS_API_VERSION,
} from "@/adafin/constants";

export interface ManhwaFeature {
  api: number;
  /** Absolute URLs, resolved against the document. */
  exchangeUrl: string;
  libraryUrl: string;
  /** The reading service's API root, without a trailing slash. */
  komgaUrl: string;
  offline: boolean;
  /** Already clamped to the app's range. */
  maxConcurrentRequests: number;
}

/**
 * The server's Home feeds (design brief §7.2, milestone S1): Continue with
 * the hides shared across devices, and New for you with followed sets and a
 * seen-watermark. Absent, the app merges Home on the device.
 */
export interface HomeFeature {
  api: number;
  /** Absolute URLs, resolved against the document. */
  continueUrl: string;
  newUrl: string;
  /** Where "Remove from Continue" is sent, when the server takes it. */
  hideUrl?: string;
}

/**
 * Manhwa requests (app-v1-spec §4, v1.1): request a series from the server's
 * catalogue. Parsed so the app knows the server offers it; the flow itself
 * is not built yet (`MANHWA_REQUESTS_BUILT`).
 */
export interface ManhwaRequestsFeature {
  api: number;
  /** Absolute URL of the requests API, resolved against the document. */
  baseUrl: string;
}

export interface Capabilities {
  /** Present only when offered at an API version this app speaks. */
  manhwa?: ManhwaFeature;
  /** Present only when offered at an API version this app speaks. */
  manhwaRequests?: ManhwaRequestsFeature;
  /** Present only when offered at an API version this app speaks. */
  home?: HomeFeature;
  /** The server offers manhwa at a newer API than this app speaks. */
  manhwaNeedsUpdate: boolean;
  seerrUrl?: string;
}

export type CapabilitiesOutcome =
  | { kind: "document"; capabilities: Capabilities }
  | { kind: "none" }
  | { kind: "transient" };

export interface CapabilitiesResponse {
  status: number;
  body: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `https://host/jellyfin/` → `https://host/jellyfin`. */
const trimTrailingSlashes = (url: string) => url.trim().replace(/\/+$/, "");

/**
 * The key a server's answers are cached under: the same server typed with a
 * trailing slash or a capitalised host is the same server.
 */
export const serverKey = (serverUrl: string): string => {
  const trimmed = trimTrailingSlashes(serverUrl);
  try {
    const url = new URL(trimmed);
    return `${url.protocol}//${url.host}${url.pathname}`
      .toLowerCase()
      .replace(/\/+$/, "");
  } catch {
    return trimmed.toLowerCase();
  }
};

/** Where a Jellyfin server at `serverUrl` publishes its capabilities. */
export const capabilitiesUrl = (serverUrl: string): string =>
  `${trimTrailingSlashes(serverUrl)}${CAPABILITIES_PATH}`;

/**
 * RFC 3986 reference resolution of `reference` against `base`. Only http and
 * https results are accepted: anything else is not a place the app may call.
 */
export const resolveReference = (
  reference: unknown,
  base: string,
): string | undefined => {
  if (typeof reference !== "string" || reference.trim() === "") return;
  try {
    const url = new URL(reference.trim(), base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (url.username || url.password) return;
    return url.toString();
  } catch {
    return;
  }
};

const clampConcurrency = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return MANHWA_CONCURRENCY_DEFAULT;
  }
  return Math.min(
    MANHWA_CONCURRENCY_MAX,
    Math.max(MANHWA_CONCURRENCY_MIN, Math.floor(value)),
  );
};

const parseManhwa = (
  value: unknown,
  documentUrl: string,
): { feature?: ManhwaFeature; needsUpdate: boolean } => {
  if (!isRecord(value)) return { needsUpdate: false };
  const api = value.api;
  if (typeof api !== "number" || !Number.isInteger(api) || api < 1) {
    return { needsUpdate: false };
  }
  if (api > MANHWA_API_VERSION) return { needsUpdate: true };

  const exchangeUrl = resolveReference(value.exchange, documentUrl);
  const libraryUrl = resolveReference(value.library, documentUrl);
  const komgaUrl = resolveReference(value.komga, documentUrl);
  // Without any one of these the feature cannot work, so it is not offered.
  if (!exchangeUrl || !libraryUrl || !komgaUrl) return { needsUpdate: false };

  return {
    needsUpdate: false,
    feature: {
      api,
      exchangeUrl,
      libraryUrl,
      komgaUrl: komgaUrl.replace(/\/+$/, ""),
      offline: value.offline === true,
      maxConcurrentRequests: clampConcurrency(value.maxConcurrentRequests),
    },
  };
};

/**
 * `features.home`: `{ api, continue, new, hide? }`. A newer major API than
 * this app speaks, or a missing feed URL, leaves Home on the device's merge.
 */
const parseHome = (
  value: unknown,
  documentUrl: string,
): HomeFeature | undefined => {
  if (!isRecord(value)) return;
  const api = value.api;
  if (typeof api !== "number" || !Number.isInteger(api) || api < 1) return;
  if (api > HOME_FEED_API_VERSION) return;
  const continueUrl = resolveReference(value.continue, documentUrl);
  const newUrl = resolveReference(value.new, documentUrl);
  if (!continueUrl || !newUrl) return;
  const hideUrl = resolveReference(value.hide, documentUrl);
  return { api, continueUrl, newUrl, ...(hideUrl ? { hideUrl } : {}) };
};

/**
 * `features.manhwaRequests`: `{ api, base }`. A newer major API than this app
 * speaks, or no usable base, leaves it out: the entries stay hidden.
 */
const parseManhwaRequests = (
  value: unknown,
  documentUrl: string,
): ManhwaRequestsFeature | undefined => {
  if (!isRecord(value)) return;
  const api = value.api;
  if (typeof api !== "number" || !Number.isInteger(api) || api < 1) return;
  if (api > MANHWA_REQUESTS_API_VERSION) return;
  const baseUrl = resolveReference(value.base, documentUrl);
  if (!baseUrl) return;
  return { api, baseUrl: baseUrl.replace(/\/+$/, "") };
};

/**
 * The capabilities in a parsed document, or undefined when it is not an Adafin
 * document this app understands (no extras).
 */
export const parseCapabilitiesDocument = (
  document: unknown,
  documentUrl: string,
): Capabilities | undefined => {
  if (!isRecord(document) || document.schema !== CAPABILITIES_SCHEMA) return;
  const features = isRecord(document.features) ? document.features : {};

  const manhwa = parseManhwa(features.manhwa, documentUrl);
  const home = parseHome(features.home, documentUrl);
  const manhwaRequests = parseManhwaRequests(
    features.manhwaRequests,
    documentUrl,
  );
  const seerr = isRecord(features.seerr) ? features.seerr : undefined;
  // An absolute URL only: a Seerr on a path of this server is not something
  // the document has promised.
  const seerrUrl =
    typeof seerr?.url === "string" && /^https?:\/\//i.test(seerr.url.trim())
      ? resolveReference(seerr.url, documentUrl)?.replace(/\/+$/, "")
      : undefined;

  return {
    ...(manhwa.feature ? { manhwa: manhwa.feature } : {}),
    manhwaNeedsUpdate: manhwa.needsUpdate,
    ...(home ? { home } : {}),
    ...(manhwaRequests ? { manhwaRequests } : {}),
    ...(seerrUrl ? { seerrUrl } : {}),
  };
};

/** What one answer from the capabilities URL means for the cache. */
export const classifyCapabilitiesResponse = (
  response: CapabilitiesResponse,
  documentUrl: string,
): CapabilitiesOutcome => {
  if (response.status === 404 || response.status === 410) {
    return { kind: "none" };
  }
  if (response.status < 200 || response.status >= 300) {
    return { kind: "transient" };
  }
  let document: unknown;
  try {
    document = JSON.parse(response.body);
  } catch {
    // Jellyfin's web client answering with HTML, for one.
    return { kind: "none" };
  }
  const capabilities = parseCapabilitiesDocument(document, documentUrl);
  return capabilities ? { kind: "document", capabilities } : { kind: "none" };
};
