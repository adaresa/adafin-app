/**
 * How long a server whose plugin answered 404 for the resolved settings, then served its
 * stored configuration, is not asked for them again, across launches. An administrator who
 * updates the plugin gets the resolved settings within this, and each refresh and launch
 * before it saves the request that would fail. A day: an hour still asked it at nearly
 * every launch, and until then only an administrator in a targeted group reads stored
 * values rather than the ones aimed at them.
 */
export const RESOLVED_SETTINGS_RETRY_MS = 24 * 60 * 60 * 1000;
