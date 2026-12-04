export const LOGS_STORAGE_KEY = "logs";

// The native player mirrors its log in here too, a couple of dozen lines a
// playback, so a smaller cap pushes startup lines out before Settings → Logs.
export const MAX_LOG_ENTRIES = 250;

// Stored for a value JSON and String() both fail on, or that throws when read.
export const UNRENDERABLE_LOG_VALUE = "[unrenderable]";

/** Past the cap a line is written but not remembered: the dedupe is lost, not lines. */
export const MAX_SESSION_REPORT_KEYS = 200;

/** The interceptor runs once per axios attempt, and React Query retries three times. */
export const SEERR_REPORT_THROTTLE_MS = 60_000;

export const REDACTED_SERVER = "[server]";
