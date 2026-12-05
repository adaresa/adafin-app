/** Jellyfin drops a request after ten minutes (`Timeout` in QuickConnectManager). */
export const QUICK_CONNECT_CODE_LIFETIME_MS = 10 * 60 * 1000;

/** Between settled requests, so slow responses never overlap. */
export const QUICK_CONNECT_POLL_INTERVAL_MS = 1000;

/** iOS reports the browser closed while it still animates away, when a new one would not show. */
export const QUICK_CONNECT_BROWSER_REOPEN_DELAY_MS = 1500;

/** React Native's Android client waits forever, which would stop the polling for good. */
export const QUICK_CONNECT_REQUEST_TIMEOUT_MS = 15 * 1000;
