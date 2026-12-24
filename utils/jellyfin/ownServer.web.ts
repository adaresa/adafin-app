// The plugin serves the browser build here, below the server's own address.
// A pattern, not a string: the plugin puts a server's base URL before every
// written "/adafin/web/app" in these files, and this one must stay as it is.
const SERVED_AT = /\/adafin\/web\/app\/?$/;

/** `base` is where the build is served; null when that is not a server's plugin, as in development. */
export const serverAt = (origin: string, base: string): string | null =>
  SERVED_AT.test(base) ? origin + base.replace(SERVED_AT, "") : null;

/** The Jellyfin server this page came from, so nobody types an address or changes it. */
export const OWN_SERVER = serverAt(
  globalThis.location?.origin ?? "",
  process.env.EXPO_BASE_URL ?? "",
);
