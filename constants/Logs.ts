/** MMKV key of the app log that Settings → Logs shows, copies and exports. */
export const LOGS_STORAGE_KEY = "logs";

// The native player mirrors its log in here too (useNativePlayerLogBridge),
// so one playback can add a couple of dozen lines; 100 was pushing the
// startup/audio-route entries out before a user got to Settings → Logs.
export const MAX_LOG_ENTRIES = 250;

// Stored in place of a value the log cannot read or render: JSON and String()
// both fail on it, or reading it throws.
export const UNRENDERABLE_LOG_VALUE = "[unrenderable]";

/**
 * How many distinct keys one session's log dedupe remembers. Past the cap a
 * new line is written without being remembered, so the session loses the
 * dedupe, not the lines.
 */
export const MAX_SESSION_REPORT_KEYS = 200;

/**
 * How long a Seerr route that failed with some status stays out of the local
 * error log. The response interceptor runs once per axios attempt, and React
 * Query retries a failing request three times.
 */
export const SEERR_REPORT_THROTTLE_MS = 60_000;

/** What stands in for the address of the user's server in a log line. */
export const REDACTED_SERVER = "[server]";
