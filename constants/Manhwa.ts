/** 1 is the bridge, 2 the plugin, preferred when a server offers both. */
export const MANHWA_API_VERSION = 2;

// The bridge drops connections beyond its worker pool, which the web reader shares.
export const MANHWA_CONCURRENCY_MIN = 1;
export const MANHWA_CONCURRENCY_MAX = 6;
export const MANHWA_CONCURRENCY_DEFAULT = 4;

export const MANHWA_REQUEST_TIMEOUT_MS = 20_000;

/** Backoff while unavailable, unless Retry-After says otherwise; capped at max. */
export const MANHWA_RETRY_BASE_MS = 1_000;
export const MANHWA_RETRY_MAX_MS = 30_000;

export const MANHWA_QUERY_RETRIES = 3;

/** Refresh while Read is in front, as the web hub does; new chapters show there. */
export const MANHWA_LIBRARY_REFRESH_MS = 60_000;

/**
 * Freshness everywhere else. A return to the foreground marks both stale, so a
 * read on another device shows when the next screen opens.
 */
export const MANHWA_LIBRARY_STALE_MS = 5 * 60_000;
export const MANHWA_CHAPTERS_STALE_MS = 5 * 60_000;

/** Pages kept loaded around the current one, as the web reader's webtoon mode. */
export const MANHWA_READER_PAGES_BEHIND = 1;
export const MANHWA_READER_PAGES_AHEAD = 3;

export const MANHWA_NEXT_CHAPTER_PREFETCH_PAGES = 3;

/** Height over width for a page with no size, until its image decodes. */
export const MANHWA_UNKNOWN_PAGE_RATIO = 1.4;

/** About two minutes of retries, the web reader's budget; then a tap retries. */
export const MANHWA_PAGE_RETRY_DELAYS_MS = [
  1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 60_000,
] as const;

export const MANHWA_PROGRESS_SETTLE_MS = 2_000;

/** Share of the screen height, in the middle, that toggles the reader's bars. */
export const MANHWA_READER_TOGGLE_BAND = 1 / 3;

/** Refused when the estimated size plus this margin exceeds free space. */
export const MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES = 500 * 1024 * 1024;
/** Api 2 gives tile sizes in pixels; its JPEGs measured 0.27 to 0.35 B/px. */
export const MANHWA_TILE_BYTES_PER_PIXEL = 0.35;

export const MANHWA_DOWNLOAD_NEXT_COUNT = 5;

/** The system decides when it runs; the interval is only the shortest asked. */
export const MANHWA_PROGRESS_TASK = "adafin-manhwa-progress";
export const MANHWA_PROGRESS_TASK_INTERVAL_MINUTES = 15;
export const MANHWA_BACKGROUND_SESSION_WAIT_MS = 10_000;

export const MANHWA_ACCESS_STORAGE_KEY = "adafin.manhwa.access.v1";
export const MANHWA_PROGRESS_STORAGE_KEY = "adafin.manhwa.progress.v1";
export const MANHWA_DOWNLOADS_STORAGE_KEY = "adafin.manhwa.downloads.v1";
/** Bridge downloads dropped by a migration; deleted at the next sign-in. */
export const MANHWA_DOWNLOADS_PURGE_STORAGE_KEY =
  "adafin.manhwa.downloads.purge";
/** Its cellular and paused values are the whole app's, video included. */
export const MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY =
  "adafin.manhwa.download-settings.v1";

/** Kept after the queue sent it, so cards show it while the library lags. */
export const MANHWA_KNOWN_PLACES_STORAGE_KEY = "adafin.manhwa.places.v1";
export const MANHWA_KNOWN_PLACES_LIMIT = 300;

/** The tile each chapter was left at, on this device only. */
export const MANHWA_STRIP_PLACES_STORAGE_KEY = "adafin.manhwa.strip-places.v1";
export const MANHWA_STRIP_PLACES_LIMIT = 60;

/** How wide the browser's reader draws its pages, on this device only. */
export const READER_WIDTH_STORAGE_KEY = "adafin.manhwa.reader-width.v1";

/** Fetched to date new chapters, as the bridge sends no arrival time. */
export const READ_NEW_CHAPTERS_DATED = 12;
export const READ_NEW_CHAPTERS_STALE_MS = 5 * 60_000;
export const READ_NEW_CHAPTERS_SHOWN = 6;
/** Up to this many series or chapters are found by looking: no search field. */
export const MANHWA_LIST_WITHOUT_SEARCH = 12;
export const READ_SORT_STORAGE_KEY = "adafin.read.sort.v1";

/** A document offering a newer major hides the request entry. */
export const MANHWA_REQUESTS_API_VERSION = 1;
/** This build has the request flow; the server's offer still decides. */
export const MANHWA_REQUESTS_BUILT = true;
/**
 * How often a listing the server is still fetching is asked again. Most
 * sources answer within about a second and a poll is a cache read on the
 * server, so results show about when they arrive.
 */
export const MANHWA_REQUESTS_POLL_MS = 1_000;
/**
 * Request covers loading at once, each also holding a request slot: the
 * server fetches two at a time, and the other slots stay free for polls,
 * details and Request.
 */
export const MANHWA_REQUEST_COVERS_AT_ONCE = 2;
/** How often the catalog is asked again while one of the user's requests is being checked. */
export const MANHWA_REQUESTS_SETTLING_POLL_MS = 10_000;
/** Polling stops after this long; the next visit, refresh or search asks again. */
export const MANHWA_REQUESTS_POLL_MAX_MS = 3 * 60_000;
export const MANHWA_REQUESTS_SETTLING_POLL_MAX_MS = 10 * 60_000;
/** Every search reaches outside sites: shorter text is not sent. */
export const MANHWA_REQUESTS_MIN_QUERY = 2;
export const MANHWA_REQUESTS_STALE_MS = 60_000;
