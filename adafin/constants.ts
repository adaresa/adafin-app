/**
 * Adafin's own tunable values (docs/conventions/constants.md), kept beside our
 * code rather than in upstream's `constants/` so upstream merges never touch
 * them.
 */

/** Where a server publishes its Adafin features, under the Jellyfin URL. */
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

/**
 * The reader (app-v1-spec §2.5). Pages kept loaded around the current one,
 * as the web reader's Classic webtoon mode keeps them: one behind, three
 * ahead. Prefetches beyond the screen go to the disk cache, never decoded.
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
 * Offline chapters (app-v1-spec §2.6). A download is refused when its
 * estimated size plus this margin is more than the device's free space.
 */
export const MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES = 500 * 1024 * 1024;

/** "Download next N unread" on the series page and in the reader. */
export const MANHWA_DOWNLOAD_NEXT_COUNT = 5;

/**
 * Unified Downloads (M12, `adafin/downloads/`). Smart downloads keep this many
 * unfinished units after the furthest finished one downloaded (design brief
 * §3: the next 2 episodes, the next 5 chapters).
 */
export const SMART_DOWNLOAD_KEEP_EPISODES = 2;
export const SMART_DOWNLOAD_KEEP_CHAPTERS = MANHWA_DOWNLOAD_NEXT_COUNT;
/**
 * How long a show's episode list counts as fresh for the smart-downloads pass
 * (it asks the server once per show with downloads, on foreground and
 * reconnect); a finished episode on this device asks again at once.
 */
export const SMART_DOWNLOAD_RECHECK_MS = 10 * 60 * 1000;
/**
 * A video failure this close before the phone leaves Wi-Fi (or loses the
 * network) is taken for the network going away: the socket breaks before
 * NetInfo reports the change. It then waits and is retried by itself.
 */
export const VIDEO_FAILURE_NETWORK_WINDOW_MS = 30_000;
/**
 * Downloads' speed is the bytes moved over this window (a moving average), so
 * it neither jumps with each progress event nor lags a change for long.
 */
export const DOWNLOAD_SPEED_WINDOW_MS = 5_000;
/** How often Downloads redraws the speed while something downloads. */
export const DOWNLOAD_SPEED_REFRESH_MS = 1_000;
/**
 * How long a network has to stay metered before the JS guard takes video
 * downloads off it (a pause restarts a video from 0; NetInfo flickers).
 */
export const WIFI_GUARD_SETTLE_MS = 3_000;
/** Video failures kept for Retry in Downloads; the oldest go first. */
export const FAILED_VIDEO_DOWNLOADS_LIMIT = 50;

/**
 * Background flush of the progress queue (§2.7), through expo-background-task.
 * The system decides when it runs; this is only the shortest interval asked.
 */
export const MANHWA_PROGRESS_TASK = "adafin-manhwa-progress";
export const MANHWA_PROGRESS_TASK_INTERVAL_MINUTES = 15;
/** How long a background run waits for the bridge session before giving up. */
export const MANHWA_BACKGROUND_SESSION_WAIT_MS = 10_000;

/** MMKV keys. Never the bridge session: that lives in memory only. */
export const CAPABILITIES_STORAGE_KEY = "adafin.capabilities.v1";
export const MANHWA_ACCESS_STORAGE_KEY = "adafin.manhwa.access.v1";
/** Reading progress not yet on the server, so it survives the app being killed. */
export const MANHWA_PROGRESS_STORAGE_KEY = "adafin.manhwa.progress.v1";
/** The offline chapter index: what is downloaded or queued, per account. */
export const MANHWA_DOWNLOADS_STORAGE_KEY = "adafin.manhwa.downloads.v1";
/**
 * Download on cellular, delete after reading, paused. Since M12 its cellular
 * and paused values are the whole app's, video included.
 */
export const MANHWA_DOWNLOAD_SETTINGS_STORAGE_KEY =
  "adafin.manhwa.download-settings.v1";
/** Smart downloads on or off (M12). */
export const SMART_DOWNLOADS_STORAGE_KEY = "adafin.downloads.smart.v1";
/** Video downloads the hub took off the network (paused, waiting for Wi-Fi). */
export const PARKED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.parked.v1";
/** Video downloads that failed, kept for Retry. */
export const FAILED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.failed.v1";
/**
 * The newest place the reader left in each series, kept after the progress
 * queue has sent it (M10, `progress/knownPlaces.ts`): cards show it while the
 * bridge library still lags.
 */
export const MANHWA_KNOWN_PLACES_STORAGE_KEY = "adafin.manhwa.places.v1";
/** Places kept across every account; the oldest go first. */
export const MANHWA_KNOWN_PLACES_LIMIT = 300;
/**
 * Titles removed from Continue on this device, per server and user (M10,
 * `home/continueHides.ts`), until the server feed's hides (S1) take over.
 */
export const CONTINUE_HIDES_STORAGE_KEY = "adafin.continue.hidden.v1";
/** Hides kept per account; the oldest go first. */
export const CONTINUE_HIDES_LIMIT = 200;

/**
 * Home (M9, design brief §2, §3, §7). Tier 0–1: the app merges Jellyfin's
 * resume, next up and latest with the bridge's library on the device.
 */
/** The newest major version of the server Home feed (`features.home`, S1) this app speaks. */
export const HOME_FEED_API_VERSION = 1;
/** A server feed slower than this falls back to the device's merge (brief §7.2). */
export const HOME_FEED_TIMEOUT_MS = 1_500;
/** Cards in Continue, after the merge. */
export const HOME_CONTINUE_LIMIT = 20;
/** Asked of Jellyfin's resume and next up each. */
export const HOME_VIDEO_FETCH_LIMIT = 20;
/**
 * Played episodes read for each show's last activity: the time a next-up
 * episode is ordered by, and what "new since you watched" is measured from.
 */
export const HOME_RECENTLY_PLAYED_LIMIT = 60;
/** Next up leaves out shows not watched for this long (`nextUpDateCutoff`). */
export const HOME_NEXT_UP_CUTOFF_DAYS = 90;
/**
 * An episode added longer ago than this is not "new", even for a show with no
 * known last watch (a favourite never started, or one watched long ago).
 */
export const HOME_NEW_MAX_AGE_DAYS = 30;
/** Cards in New for you and in Recently added. */
export const HOME_NEW_LIMIT = 20;
export const HOME_RECENT_LIMIT = 20;
/**
 * Films and episodes asked by date added: Recently added, and New for you's
 * unwatched episodes. One busy evening of a season's episodes fits.
 */
export const HOME_RECENT_FETCH_LIMIT = 80;
/** Titles the featured hero rotates through (mockup B: four dots). */
export const HOME_HERO_LIMIT = 4;
/** How long Home's Jellyfin answers count as fresh before a refetch on focus. */
export const HOME_STALE_MS = 30_000;

/**
 * Read (M10, design brief §2): the featured hero, Continue reading, New
 * chapters by day and All series.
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
 * Search & Add (M13, design brief §2): one field, results from the library
 * (Watch) and the bridge (Read), Seerr's Discover and requests.
 */
/** How long typing must pause before a search goes out. */
export const SEARCH_DEBOUNCE_MS = 250;
/** Results asked of Jellyfin per kind (movies, shows, episodes). */
export const SEARCH_WATCH_LIMIT = 24;
/** Collections, people and music asked of Jellyfin together. */
export const SEARCH_MORE_LIMIT = 12;
/** Rows a section shows before "Show all". */
export const SEARCH_SECTION_SHOWN = 6;
/** "Not in your library" rows from Seerr. */
export const SEARCH_ADD_LIMIT = 8;
/** How long a search's answers count as fresh. */
export const SEARCH_STALE_MS = 60_000;
/** Recent searches kept on this device, newest first. */
export const SEARCH_RECENT_LIMIT = 8;
export const SEARCH_RECENT_STORAGE_KEY = "adafin.search.recent.v1";
/** Posters per Discover row (Seerr's first page holds 20). */
export const DISCOVER_ROW_LIMIT = 20;
/** How long Discover's rows count as fresh. */
export const DISCOVER_STALE_MS = 10 * 60_000;
/** Requests on Your requests' first page, and in Search's preview of it. */
export const MY_REQUESTS_PAGE_SIZE = 20;
export const MY_REQUESTS_PREVIEW = 3;
/**
 * The newest major version of the manhwa requests API (app-v1-spec §4.2)
 * this app would speak. A document offering a newer one hides the entry.
 */
export const MANHWA_REQUESTS_API_VERSION = 1;
/**
 * Whether this build has the manhwa request flow (app-v1-spec §4, planned
 * for v1.1). It is not built: the entries (Read's +, Search's manhwa Add)
 * stay hidden even on a server that offers `manhwaRequests`, so nothing
 * leads to a page that does not exist (brief §1, no dead ends). The build
 * that adds the flow turns this on; the server's flag then decides.
 */
export const MANHWA_REQUESTS_BUILT = false;

/**
 * Watch (M10, design brief §2): Up next, a shelf per Movies and Shows
 * library, the chips, and the Movies / Shows grids.
 */
/** Posters on a library's shelf. */
export const WATCH_SHELF_LIMIT = 16;
/** Up next cards. */
export const WATCH_UP_NEXT_LIMIT = 12;
/** Titles asked per page of a Movies or Shows grid. */
export const WATCH_GRID_PAGE_SIZE = 60;
/** The grids' sort and filters, remembered on this device per kind. */
export const WATCH_GRID_STORAGE_KEY = "adafin.watch.grid.v1";

/**
 * A grid's narrowest cell: a phone gets three columns. From the larger
 * Dynamic Type sizes up the cells widen, so titles keep room to wrap.
 */
export const GRID_MIN_CELL = 104;
export const GRID_MIN_CELL_LARGE_TEXT = 150;
/** The font scale from which a grid uses its wide cells. */
export const GRID_LARGE_TEXT_SCALE = 1.35;

/**
 * Detail pages (M11, design brief §4.4): one template for shows, films and
 * manhwa series.
 */
/** The hero's least height, status bar included (mockup A: 300). */
export const DETAIL_HERO_MIN_HEIGHT = 300;
/** How far the poster rises into the hero. */
export const DETAIL_POSTER_OVERLAP = 118;
export const DETAIL_POSTER_WIDTH = 104;
/** How much a cover standing in for a backdrop is blurred. */
export const DETAIL_HERO_BLUR_RADIUS = 30;
/** The overview's lines before "more". */
export const DETAIL_OVERVIEW_LINES = 3;
/**
 * The font scale from which the actions row becomes a list (brief §5.6: from
 * the accessibility sizes up).
 */
export const DETAIL_ACTIONS_LIST_SCALE = 1.35;
/** How a manhwa series' chapters are listed, remembered on this device. */
export const DETAIL_CHAPTER_ORDER_STORAGE_KEY = "adafin.detail.chapterOrder.v1";
