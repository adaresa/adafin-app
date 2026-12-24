/** Auto measures the link the way jellyfin-web's bitrate test does. */
export const AUTO_BITRATE_KEY = "Auto";
export const MAX_BITRATE_KEY = "Max";

/**
 * Auto and Max in a play request, route and quality menu, where a quality is
 * otherwise bit/s. The players resolve Auto first; the server never sees either.
 */
export const AUTO_BITRATE_VALUE = "auto";
export const MAX_BITRATE_VALUE = "max";

/** The native quality menu returns a bitrate as the index; these can't be one. */
export const NATIVE_MAX_QUALITY_INDEX = -1;
export const NATIVE_AUTO_QUALITY_INDEX = -2;

/** Answers with as many bytes as it is asked. */
export const BITRATE_TEST_PATH = "/Playback/BitrateTest";
export const BITRATE_TEST_CACHE_CONTROL = "no-cache, no-store";

export const BITRATE_DETECTION_TTL_MS = 60 * 60 * 1000;

/**
 * Cache slack for a stream to count as downloaded: a swap over a stream still
 * downloading keeps the previous measure.
 */
export const AUTO_STREAM_CACHED_TO_END_SLACK_SECONDS = 2;

/**
 * Measuring ahead of Play waits this long after the app opens or a video
 * closes, and for the page's own requests, which would slow the measure.
 */
export const BITRATE_AHEAD_DELAY_MS = 4_000;

/** A failed detection is remembered so later plays don't wait on it again. */
export const BITRATE_DETECTION_RETRY_MS = 2 * 60 * 1000;

/**
 * Per request, body included, since playback waits on it. A body still arriving
 * is measured on what came; missing headers is a failure.
 */
export const BITRATE_REQUEST_TIMEOUT_MS = 5_000;

/** Run in order; a rate under `stopBelow` (bit/s) ends the detection there. */
export const BITRATE_TESTS = [
  { bytes: 500_000, stopBelow: 500_000 },
  { bytes: 1_000_000, stopBelow: 20_000_000 },
  { bytes: 3_000_000, stopBelow: 50_000_000 },
] as const;

/** Share of the measured rate a stream may take: the link varies. */
export const DETECTED_BITRATE_RATIO = 0.7;

/** Per server address and network, so a recent network is not measured again. */
export const AUTO_BITRATE_MEASURES_STORAGE_KEY = "autoBitrateMeasures";

export const AUTO_BITRATE_RATIO_CHOICES = [0.5, 0.6, 0.7, 0.8, 0.9] as const;

/** Minutes; the durations the inactivity timeout already names. */
export const AUTO_BITRATE_TTL_CHOICES = [15, 30, 60, 240, 1440] as const;

/** 0 is none. */
export const AUTO_BITRATE_IN_NETWORK_MIN_CHOICES = [
  0, 40_000_000, 80_000_000, 140_000_000, 200_000_000,
] as const;

/** The server reads the requested bitrate as a 32 bit integer. */
export const MAX_DETECTED_BITRATE = 2_147_483_647;

/** A few-megabyte test ends before a local network gets up to speed. */
export const IN_NETWORK_MIN_BITRATE = 140_000_000;

/**
 * Auto during playback (`utils/adaptiveAuto.ts`): a stall this long in the
 * window, or a cache this low, asks again at what the link carried. Nothing
 * counts in the grace after a start, swap or seek, nor near the end of a file,
 * where the cache empties by itself.
 */
export const ADAPTIVE_STALL_BUDGET_MS = 2_000;
export const ADAPTIVE_STALL_WINDOW_MS = 60_000;
export const ADAPTIVE_LOW_CACHE_SECONDS = 2;
export const ADAPTIVE_LOW_CACHE_MS = 3_000;
export const ADAPTIVE_GRACE_MS = 5_000;
/** The player sends nothing while a stall lasts, so it is polled. */
export const ADAPTIVE_STALL_CHECK_MS = 1_000;
export const ADAPTIVE_END_MARGIN_SECONDS = 15;

/**
 * Throughput is read from cache growth after the cache was last full (a full
 * cache reads no faster than it plays); a shorter span says too little.
 */
export const ADAPTIVE_THROUGHPUT_WINDOW_MS = 20_000;
export const ADAPTIVE_THROUGHPUT_MIN_SPAN_MS = 5_000;
export const ADAPTIVE_FULL_CACHE_SHARE = 0.9;
/** mpv's default read-ahead, used when the settings do not say. */
export const ADAPTIVE_CACHE_TARGET_SECONDS = 10;

/**
 * A step down is a tenth at least; without a link reading it takes three
 * quarters of the bitrate, never under the lowest cap.
 */
export const ADAPTIVE_MIN_STEP = 0.9;
export const ADAPTIVE_STEP_DOWN_FACTOR = 0.75;
export const ADAPTIVE_MIN_BITRATE = 250_000;

/**
 * A stream under Auto's start is re-measured after playing this long without a
 * stall and with its cache this full, so the measure has the link to itself.
 * It steps up at half as much again; otherwise the wait doubles, up to the max.
 */
export const ADAPTIVE_PROBE_AFTER_MS = 2 * 60_000;
export const ADAPTIVE_PROBE_MAX_DELAY_MS = 30 * 60_000;
/** A lower stream that could not start is asked for again after this. */
export const ADAPTIVE_RETRY_AFTER_FAILURE_MS = 30_000;
export const ADAPTIVE_PROBE_CACHE_SHARE = 0.8;
export const ADAPTIVE_STEP_UP_MARGIN = 1.5;
