/**
 * The newest major version of the manhwa API this app speaks. 1 is the
 * bridge with its reading service; 2 is the Adafin plugin over Jellyfin's
 * Books libraries, preferred when a server offers both.
 */
export const MANHWA_API_VERSION = 2;

/**
 * The app clamps the server's `maxConcurrentRequests` to this range; the
 * bridge drops connections beyond its worker pool, which the web reader shares.
 */
export const MANHWA_CONCURRENCY_MIN = 1;
export const MANHWA_CONCURRENCY_MAX = 6;
/** Used when a document leaves `maxConcurrentRequests` out. */
export const MANHWA_CONCURRENCY_DEFAULT = 4;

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

/**
 * The library refreshes this often while Read is in front, as the web hub
 * does; that is where new chapters show. Read also counts a library this old
 * as stale when it opens.
 */
export const MANHWA_LIBRARY_REFRESH_MS = 60_000;

/**
 * How long the library and a chapter list count as fresh everywhere else: the
 * series page, the reader and Search use the cached answer and ask again only
 * after this. A return to the foreground marks both stale at once, so a read
 * on another device shows when the next screen opens.
 */
export const MANHWA_LIBRARY_STALE_MS = 5 * 60_000;
export const MANHWA_CHAPTERS_STALE_MS = 5 * 60_000;

/** Komga's page size for a chapter list, as the web hub asks. */
export const MANHWA_CHAPTER_PAGE_SIZE = 500;

/**
 * The reader. Pages kept loaded around the current one, as the web reader's
 * Classic webtoon mode keeps them: one behind, three ahead. Prefetches beyond the screen go to the disk cache, never decoded.
 */
export const MANHWA_READER_PAGES_BEHIND = 1;
export const MANHWA_READER_PAGES_AHEAD = 3;

/** Within this many pages of a chapter's end, the next chapter is prefetched. */
export const MANHWA_NEXT_CHAPTER_PREFETCH_PAGES = 3;

/**
 * Height over width for a page the server gave no size for, until its image
 * decodes and tells the real one.
 */
export const MANHWA_UNKNOWN_PAGE_RATIO = 1.4;

/**
 * Waits before each automatic retry of a failed page: seven retries over
 * about two minutes, the web reader's budget. Then the page offers a tap.
 */
export const MANHWA_PAGE_RETRY_DELAYS_MS = [
  1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 60_000,
] as const;

/** A reading position is written once it has held this long. */
export const MANHWA_PROGRESS_SETTLE_MS = 2_000;

/** The middle band of the screen, as a share of its height, that toggles the reader's bars. */
export const MANHWA_READER_TOGGLE_BAND = 1 / 3;

/**
 * Offline chapters. A download is refused when its estimated size plus this
 * margin is more than the device's free space.
 */
export const MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES = 500 * 1024 * 1024;
/**
 * Api 2 gives tile sizes in pixels, not bytes: its JPEGs measured 0.27 to
 * 0.35 bytes a pixel (274-356 KB for 720 x 1,428), so a download's space is
 * estimated at the high end.
 */
export const MANHWA_TILE_BYTES_PER_PIXEL = 0.35;

/** "Download next N unread" on the series page and in the reader. */
export const MANHWA_DOWNLOAD_NEXT_COUNT = 5;

/**
 * Background flush of the progress queue, through expo-background-task.
 * The system decides when it runs; this is only the shortest interval asked.
 */
export const MANHWA_PROGRESS_TASK = "adafin-manhwa-progress";
export const MANHWA_PROGRESS_TASK_INTERVAL_MINUTES = 15;
/** How long a background run waits for the bridge session before giving up. */
export const MANHWA_BACKGROUND_SESSION_WAIT_MS = 10_000;

export const MANHWA_ACCESS_STORAGE_KEY = "adafin.manhwa.access.v1";
/** Reading progress not yet on the server, so it survives the app being killed. */
export const MANHWA_PROGRESS_STORAGE_KEY = "adafin.manhwa.progress.v1";
/** The offline chapter index: what is downloaded or queued, per account. */
export const MANHWA_DOWNLOADS_STORAGE_KEY = "adafin.manhwa.downloads.v1";
/**
 * Download on cellular, delete after reading, paused. Its cellular and paused
 * values are the whole app's, video included.
 */
export const MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY =
  "adafin.manhwa.download-settings.v1";

/**
 * The newest place the reader left in each series, kept after the progress
 * queue has sent it (`progress/knownPlaces.ts`): cards show it while the
 * bridge library still lags.
 */
export const MANHWA_KNOWN_PLACES_STORAGE_KEY = "adafin.manhwa.places.v1";
/** Places kept across every account; the oldest go first. */
export const MANHWA_KNOWN_PLACES_LIMIT = 300;

/**
 * Read: the featured hero, Continue reading, New chapters by day and All
 * series.
 */
/**
 * Series whose chapter list is fetched to date their new chapters, while the
 * bridge's library sends no arrival time: one request each.
 */
export const READ_NEW_CHAPTERS_DATED = 12;
/** How long those chapter lists count as fresh. */
export const READ_NEW_CHAPTERS_STALE_MS = 5 * 60_000;
/** New chapters rows shown before "See all". */
export const READ_NEW_CHAPTERS_SHOWN = 6;
/** All series' sort order, remembered on this device. */
export const READ_SORT_STORAGE_KEY = "adafin.read.sort.v1";

/**
 * The newest major version of the manhwa requests API this app would speak. A document offering a newer one hides the entry.
 */
export const MANHWA_REQUESTS_API_VERSION = 1;
/**
 * Whether this build has the manhwa request flow. It is not built: the
 * entries (Read's +, Search's manhwa Add) stay hidden even on a server that
 * offers `manhwaRequests`, so nothing leads to a page that does not exist.
 * The build that adds the flow turns this on; the server's flag then decides.
 */
export const MANHWA_REQUESTS_BUILT = false;
