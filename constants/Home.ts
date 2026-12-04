/**
 * Titles removed from Continue on this device, per server and user
 * (`home/continueHides.ts`): the hides themselves without a server feed, and
 * with one, until its next answer leaves them out.
 */
export const CONTINUE_HIDES_STORAGE_KEY = "adafin.continue.hidden.v1";
/** Hides kept per account; the oldest go first. */
export const CONTINUE_HIDES_LIMIT = 200;

/** The newest major version of the server Home feed (`features.home`) this app speaks. */
export const HOME_FEED_API_VERSION = 1;
/** A server feed slower than this falls back to the device's merge. */
export const HOME_FEED_TIMEOUT_MS = 1_500;
/** Hidden libraries the server feed takes in `excludeLibraries` (its limit). */
export const HOME_FEED_EXCLUDE_LIMIT = 100;
/*
 * Without a server feed, the device merges Jellyfin's resume, next up and
 * latest with the manhwa library; the limits below are that merge's.
 */
/** Cards in Continue, after the merge. */
export const HOME_CONTINUE_LIMIT = 20;
/** Asked of Jellyfin's resume and next up each. */
export const HOME_VIDEO_FETCH_LIMIT = 20;
/**
 * Played episodes read for each show's last activity: the time a next-up
 * episode is ordered by, and what "new since you watched" is measured from.
 */
export const HOME_RECENTLY_PLAYED_LIMIT = 60;
/** Next up leaves out shows not watched for this long (`nextUpDateCutoff`). */
export const HOME_NEXT_UP_CUTOFF_DAYS = 90;
/**
 * An episode added longer ago than this is not "new", even for a show with no
 * known last watch (a favourite never started, or one watched long ago).
 */
export const HOME_NEW_MAX_AGE_DAYS = 30;
/** Cards in New for you and in Recently added. */
export const HOME_NEW_LIMIT = 20;
export const HOME_RECENT_LIMIT = 20;
/**
 * Films and episodes asked by date added: Recently added, and New for you's
 * unwatched episodes. One busy evening of a season's episodes fits.
 */
export const HOME_RECENT_FETCH_LIMIT = 80;
/** Titles the featured hero rotates through (four dots). */
export const HOME_HERO_LIMIT = 4;
/** How long Home's Jellyfin answers count as fresh before a refetch on focus. */
export const HOME_STALE_MS = 30_000;
