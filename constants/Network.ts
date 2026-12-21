/** Before a failed server check is believed: a weak connection loses single requests. */
export const SERVER_CHECK_CONFIRM_MS = 2_000;
/** While the server is unreachable it is asked again, each wait twice the last. */
export const SERVER_RECHECK_MIN_MS = 3_000;
export const SERVER_RECHECK_MAX_MS = 60_000;
