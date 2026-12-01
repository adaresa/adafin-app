/**
 * AdaFin's own tunable values (docs/conventions/constants.md), kept beside our
 * code rather than in upstream's `constants/` so upstream merges never touch
 * them.
 */

/** Where a server publishes its AdaFin features, under the Jellyfin URL. */
export const CAPABILITIES_PATH = "/adafin/v1/capabilities";

/** The capability document schema this app reads. */
export const CAPABILITIES_SCHEMA = 1;

/** The newest major version of the manhwa API this app speaks. */
export const MANHWA_API_VERSION = 1;

/**
 * The app clamps the server's `maxConcurrentRequests` to this range; the
 * bridge drops connections beyond its worker pool, which the web reader shares.
 */
export const MANHWA_CONCURRENCY_MIN = 1;
export const MANHWA_CONCURRENCY_MAX = 6;
/** Used when a document leaves `maxConcurrentRequests` out. */
export const MANHWA_CONCURRENCY_DEFAULT = 4;

/** How long the capability request may take before it counts as transient. */
export const CAPABILITIES_TIMEOUT_MS = 10_000;

/** How long one bridge or reading-service request may take. */
export const MANHWA_REQUEST_TIMEOUT_MS = 20_000;

/**
 * Exchange attempts before the tab shows "temporarily unavailable". A 503
 * carries Retry-After (2 s from the bridge); network errors back off from
 * MANHWA_RETRY_BASE_MS. Both waits are capped at MANHWA_RETRY_MAX_MS.
 */
export const MANHWA_EXCHANGE_ATTEMPTS = 3;
export const MANHWA_RETRY_BASE_MS = 1_000;
export const MANHWA_RETRY_MAX_MS = 30_000;

/** How many times a library or chapter query is retried while unavailable. */
export const MANHWA_QUERY_RETRIES = 3;

/** The library refreshes this often while its screen is in front, as the web hub does. */
export const MANHWA_LIBRARY_REFRESH_MS = 60_000;

/** Komga's page size for a chapter list, as the web hub asks. */
export const MANHWA_CHAPTER_PAGE_SIZE = 500;

/** MMKV keys. Never the bridge session: that lives in memory only. */
export const CAPABILITIES_STORAGE_KEY = "adafin.capabilities.v1";
export const MANHWA_ACCESS_STORAGE_KEY = "adafin.manhwa.access.v1";
