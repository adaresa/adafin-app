/** Under the Jellyfin URL. */
export const CAPABILITIES_PATH = "/adafin/v1/capabilities";
export const CAPABILITIES_SCHEMA = 1;
/** The newest `features.notifications` api this app speaks. */
export const NOTIFICATIONS_API_VERSION = 1;
/** Past it the failure counts as transient. */
export const CAPABILITIES_TIMEOUT_MS = 10_000;
/** Never the bridge session: that lives in memory only. */
export const CAPABILITIES_STORAGE_KEY = "adafin.capabilities.v1";
