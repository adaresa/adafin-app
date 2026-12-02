/** Where a server publishes its Adafin features, under the Jellyfin URL. */
export const CAPABILITIES_PATH = "/adafin/v1/capabilities";

/** The capability document schema this app reads. */
export const CAPABILITIES_SCHEMA = 1;

/** How long the capability request may take before it counts as transient. */
export const CAPABILITIES_TIMEOUT_MS = 10_000;

/** MMKV keys. Never the bridge session: that lives in memory only. */
export const CAPABILITIES_STORAGE_KEY = "adafin.capabilities.v1";
