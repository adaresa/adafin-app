/** What Adafin calls itself to the outside world. */

/** The URL scheme the app registers (`app.json` `expo.scheme`). */
export const ADAFIN_URL_SCHEME = "adafin";

/**
 * The client name Jellyfin records for this app's sessions and devices.
 * Server-side policy matches it exactly (the Adafin subtitle burn-in
 * exemption), so changing it is a server change too.
 */
export const ADAFIN_CLIENT_NAME = "Adafin";

/** Where the source of this build is published (MPL-2.0). */
export const ADAFIN_SOURCE_URL = "https://github.com/adaresa/adafin-app";

/**
 * The project Adafin is a fork of, named in Settings → About. A constant
 * rather than translation text: `bun run guards` rejects "Streamyfin" in en.json
 * so a leftover upstream string cannot slip through.
 */
export const UPSTREAM_PROJECT = {
  name: "Streamyfin",
  url: "https://github.com/streamyfin/streamyfin",
} as const;

/**
 * The privacy policy and support pages on adafin.app (source: the
 * adaresa/adafin-site repository). App Store review needs the privacy policy
 * reachable from inside the app (guideline 5.1.1(i)); About shows each row.
 */
export const ADAFIN_PRIVACY_POLICY_URL: string | undefined =
  "https://adafin.app/privacy/";
export const ADAFIN_SUPPORT_URL: string | undefined =
  "https://adafin.app/support/";

/**
 * The App Store listing, reported to Jellyfin in the session capabilities.
 * TODO(app store): set once the app has a listing.
 */
export const ADAFIN_APP_STORE_URL: string | undefined = undefined;

/**
 * The icon Jellyfin's dashboard shows for this client's sessions, reported in
 * the session capabilities. Unset, the dashboard shows its generic icon.
 */
export const ADAFIN_CLIENT_ICON_URL: string | undefined =
  "https://adafin.app/assets/icon-512.png";
