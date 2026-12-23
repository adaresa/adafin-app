/**
 * Per server and user. Without a server feed they are the hides; with one,
 * they last until its next answer leaves the titles out.
 */
export const CONTINUE_HIDES_STORAGE_KEY = "adafin.continue.hidden.v1";
/** Per account; the oldest go first. */
export const CONTINUE_HIDES_LIMIT = 200;

/** Newest server Home feed (`features.home`) major this app speaks. */
export const HOME_FEED_API_VERSION = 1;
/** A slower server feed falls back to the device's merge. */
export const HOME_FEED_TIMEOUT_MS = 1_500;
/** The server feed's own limit on `excludeLibraries`. */
export const HOME_FEED_EXCLUDE_LIMIT = 100;

// The device's merge, without a server feed: Jellyfin's resume, next up and
// latest with the manhwa library.
export const HOME_CONTINUE_LIMIT = 20;
/** Resume and next up each. */
export const HOME_VIDEO_FETCH_LIMIT = 20;
/** For each show's last activity: next up's order and what "new" is measured from. */
export const HOME_RECENTLY_PLAYED_LIMIT = 60;
/** `nextUpDateCutoff`. */
export const HOME_NEXT_UP_CUTOFF_DAYS = 90;
/** Even for a show with no known last watch. */
export const HOME_NEW_MAX_AGE_DAYS = 30;
export const HOME_NEW_LIMIT = 20;
export const HOME_RECENT_LIMIT = 20;
/** By date added; one busy evening of a season's episodes fits. */
export const HOME_RECENT_FETCH_LIMIT = 80;
/** Continue's cards on screen before a phone's row is scrolled. */
export const HOME_CONTINUE_IN_SIGHT = 2;
/** Four dots. */
export const HOME_HERO_LIMIT = 4;
/** How long the hero rests on a page before moving to the next by itself. */
export const HOME_HERO_DWELL_MS = 7_000;
/** Before a refetch on focus. */
export const HOME_STALE_MS = 30_000;
