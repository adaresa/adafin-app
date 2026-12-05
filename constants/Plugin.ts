/**
 * After the plugin answered 404 for the resolved settings, across launches. An
 * hour still asked at nearly every launch; a day bounds how long an updated
 * plugin waits.
 */
export const RESOLVED_SETTINGS_RETRY_MS = 24 * 60 * 60 * 1000;
