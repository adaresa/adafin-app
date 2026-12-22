/** `app.json` `expo.scheme`. */
export const ADAFIN_URL_SCHEME = "adafin";

/** Server-side policy matches it exactly (subtitle burn-in exemption). */
export const ADAFIN_CLIENT_NAME = "Adafin";

/** MPL-2.0. */
export const ADAFIN_SOURCE_URL = "https://github.com/adaresa/adafin-app";

/**
 * Credited on the open-source licences page. A constant, not translation text:
 * `bun run guards` rejects "Streamyfin" in en.json.
 */
export const UPSTREAM_PROJECT = {
  name: "Streamyfin",
  url: "https://github.com/streamyfin/streamyfin",
  license: "MPL-2.0",
} as const;

/** App Store review needs the privacy policy reachable in the app (5.1.1(i)). */
export const ADAFIN_PRIVACY_POLICY_URL: string | undefined =
  "https://adafin.app/privacy/";
export const ADAFIN_SUPPORT_URL: string | undefined =
  "https://adafin.app/support/";

/** Reported in the session capabilities. TODO(app store): set once listed. */
export const ADAFIN_APP_STORE_URL: string | undefined = undefined;

/** Jellyfin's dashboard icon for this client's sessions. */
export const ADAFIN_CLIENT_ICON_URL: string | undefined =
  "https://adafin.app/assets/icon-512.png";
