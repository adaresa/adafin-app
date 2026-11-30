/**
 * What AdaFin calls itself to the outside world. Upstream's call sites read
 * these instead of their own literals (FORK.md).
 */

/**
 * The client name Jellyfin records for this app's sessions and devices.
 * Server-side policy matches it exactly (the AdaFin subtitle burn-in
 * exemption), so changing it is a server change too.
 */
export const ADAFIN_CLIENT_NAME = "AdaFin";

/** Where the source of this build is published (MPL-2.0). */
export const ADAFIN_SOURCE_URL = "https://github.com/adaresa/adafin-app";

/**
 * The App Store listing, reported to Jellyfin in the session capabilities.
 * TODO(app store): set once the app has a listing.
 */
export const ADAFIN_APP_STORE_URL: string | undefined = undefined;

/**
 * The icon Jellyfin's dashboard shows for this client's sessions. Unset, the
 * dashboard shows its generic icon.
 * TODO(branding): point at an AdaFin badge once there is one.
 */
export const ADAFIN_CLIENT_ICON_URL: string | undefined = undefined;
