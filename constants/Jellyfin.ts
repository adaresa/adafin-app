/** What a Jellyfin server calls itself in its public system info. */
export const JELLYFIN_PRODUCT_NAME = "Jellyfin Server";

const DASHED_GUID =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/**
 * The two forms the server writes an id in: 32 hex digits, or the dashed GUID.
 * Match without case; grouped so a caller can anchor or extend it.
 */
export const JELLYFIN_ID_PATTERN = `(?:[0-9a-f]{32}|${DASHED_GUID})`;

/**
 * The forms the server reads an id parameter in (.NET's Guid.TryParse): also
 * the dashed form in braces or parentheses, trimmed by the caller. Anything
 * else is a 400. TryParse's hex literal form is left out: nothing writes it.
 */
export const JELLYFIN_ID_PARAMETER_PATTERN = `(?:${JELLYFIN_ID_PATTERN}|\\{${DASHED_GUID}\\}|\\(${DASHED_GUID}\\))`;

/** Bounds how long a version-gated feature lags behind a server upgrade. */
export const SERVER_INFO_STALE_TIME_MS = 12 * 60 * 60 * 1000;

/** Sign-out does not wait; this bounds a request to a server that went away. */
export const SIGN_OUT_SESSION_END_TIMEOUT_MS = 15_000;
