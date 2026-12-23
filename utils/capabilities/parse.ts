/**
 * 404/410, non-JSON or an unknown `schema` means no Adafin extras; any other
 * failure is transient and keeps the cache, so a server restart never hides a tab.
 */
import {
  CAPABILITIES_PATH,
  CAPABILITIES_SCHEMA,
  NOTIFICATIONS_API_VERSION,
} from "@/constants/Capabilities";
import { HOME_FEED_API_VERSION } from "@/constants/Home";
import {
  MANHWA_API_VERSION,
  MANHWA_CONCURRENCY_DEFAULT,
  MANHWA_CONCURRENCY_MAX,
  MANHWA_CONCURRENCY_MIN,
  MANHWA_REQUESTS_API_VERSION,
} from "@/constants/Manhwa";

export interface ManhwaFeature {
  api: 2;
  /** Without a trailing slash. */
  baseUrl: string;
  offline: true;
  maxConcurrentRequests: number;
}

/** Server-merged Home feeds (the plugin's `docs/api.md`); absent, Home merges on the device. */
export interface HomeFeature {
  api: number;
  continueUrl: string;
  newUrl: string;
  /** "Remove from Continue" and its undo, when the server takes them. */
  hideUrl?: string;
  unhideUrl?: string;
}

/** The manhwa requests API: `features/manhwa/requests/`. */
export interface ManhwaRequestsFeature {
  api: number;
  baseUrl: string;
}

/** Phone notifications: `utils/notificationPaths.ts`. */
export interface NotificationsFeature {
  api: number;
  baseUrl: string;
}

export interface Capabilities {
  // Each feature only at an API version this app speaks.
  manhwa?: ManhwaFeature;
  manhwaRequests?: ManhwaRequestsFeature;
  home?: HomeFeature;
  notifications?: NotificationsFeature;
  /** Manhwa offered at a newer API than this app speaks. */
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

const trimTrailingSlashes = (url: string) => url.trim().replace(/\/+$/, "");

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

export const capabilitiesUrl = (serverUrl: string): string =>
  `${trimTrailingSlashes(serverUrl)}${CAPABILITIES_PATH}`;

/** RFC 3986 resolution; only http(s) without credentials is a place the app may call. */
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

// pluginGet only reaches the signed-in server: undefined for a URL elsewhere.
export const pluginPath = (
  basePath: string,
  url: string,
): string | undefined => {
  const base = basePath.replace(/\/+$/, "");
  return url.toLowerCase().startsWith(`${base.toLowerCase()}/`)
    ? url.slice(base.length)
    : undefined;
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

/** `{ api: 2, base, maxConcurrentRequests? }`; a newer api is flagged for an update. */
const parseManhwa = (
  value: unknown,
  documentUrl: string,
): { feature?: ManhwaFeature; needsUpdate: boolean } => {
  if (!isRecord(value)) return { needsUpdate: false };
  const api = value.api;
  if (typeof api !== "number" || !Number.isInteger(api)) {
    return { needsUpdate: false };
  }
  if (api > MANHWA_API_VERSION) return { needsUpdate: true };
  if (api !== MANHWA_API_VERSION) return { needsUpdate: false };
  const baseUrl = resolveReference(value.base, documentUrl);
  if (!baseUrl) return { needsUpdate: false };
  return {
    feature: {
      api: 2,
      baseUrl: baseUrl.replace(/\/+$/, ""),
      offline: true,
      maxConcurrentRequests: clampConcurrency(value.maxConcurrentRequests),
    },
    needsUpdate: false,
  };
};

/** `{ api, continue, new, hide?, unhide? }`. */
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
  const unhideUrl = resolveReference(value.unhide, documentUrl);
  return {
    api,
    continueUrl,
    newUrl,
    ...(hideUrl ? { hideUrl } : {}),
    ...(unhideUrl ? { unhideUrl } : {}),
  };
};

/** `{ api, base }`. */
const parseBased = (
  value: unknown,
  documentUrl: string,
  newestApi: number,
): { api: number; baseUrl: string } | undefined => {
  if (!isRecord(value)) return;
  const api = value.api;
  if (typeof api !== "number" || !Number.isInteger(api) || api < 1) return;
  if (api > newestApi) return;
  const baseUrl = resolveReference(value.base, documentUrl);
  if (!baseUrl) return;
  return { api, baseUrl: baseUrl.replace(/\/+$/, "") };
};

export const parseCapabilitiesDocument = (
  document: unknown,
  documentUrl: string,
): Capabilities | undefined => {
  if (!isRecord(document) || document.schema !== CAPABILITIES_SCHEMA) return;
  const features = isRecord(document.features) ? document.features : {};

  const manhwa = parseManhwa(features.manhwa, documentUrl);
  const home = parseHome(features.home, documentUrl);
  const manhwaRequests = parseBased(
    features.manhwaRequests,
    documentUrl,
    MANHWA_REQUESTS_API_VERSION,
  );
  const notifications = parseBased(
    features.notifications,
    documentUrl,
    NOTIFICATIONS_API_VERSION,
  );
  const seerr = isRecord(features.seerr) ? features.seerr : undefined;
  // Absolute only: a relative Seerr path is not something the document promised.
  const seerrUrl =
    typeof seerr?.url === "string" && /^https?:\/\//i.test(seerr.url.trim())
      ? resolveReference(seerr.url, documentUrl)?.replace(/\/+$/, "")
      : undefined;

  return {
    ...(manhwa.feature ? { manhwa: manhwa.feature } : {}),
    manhwaNeedsUpdate: manhwa.needsUpdate,
    ...(home ? { home } : {}),
    ...(manhwaRequests ? { manhwaRequests } : {}),
    ...(notifications ? { notifications } : {}),
    ...(seerrUrl ? { seerrUrl } : {}),
  };
};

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
    // Jellyfin's web client answering with HTML, say.
    return { kind: "none" };
  }
  const capabilities = parseCapabilitiesDocument(document, documentUrl);
  return capabilities ? { kind: "document", capabilities } : { kind: "none" };
};
