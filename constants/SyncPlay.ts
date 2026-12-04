// Values marked "Jellyfin" mirror the server or Jellyfin Web; move them only
// with those, or groups shared with Web clients drift.

import type { SyncPlayRepeatMode } from "@/features/syncplay/types";

const TICKS_PER_SECOND = 10_000_000;

/** In the order a press steps through them. */
export const SYNCPLAY_REPEAT_MODES: readonly SyncPlayRepeatMode[] = [
  "RepeatNone",
  "RepeatAll",
  "RepeatOne",
];

/**
 * The SDK has no timeout and requests run one at a time, so one that never
 * settles would hold every later pause, seek and clock sample.
 */
export const SYNCPLAY_REQUEST_TIMEOUT_MS = 10_000;

export const SYNCPLAY_JOIN_TIMEOUT_MS = 15_000;

/** The group waits on every member, so one that cannot load must leave. */
export const SYNCPLAY_READY_TIMEOUT_MS = 30_000;

/** Jellyfin: the server rejects readiness beyond its MaxPlaybackOffset. */
export const SYNCPLAY_READY_TOLERANCE_TICKS = TICKS_PER_SECOND / 2;

/**
 * Seeking a paused decoder to where it already is makes it report buffering,
 * which sends the whole group back to waiting.
 */
export const SYNCPLAY_SEEK_TOLERANCE_TICKS = TICKS_PER_SECOND / 10;

/** Jellyfin Web: the sample with the lowest delay wins. */
export const SYNCPLAY_CLOCK_SAMPLES = 8;
/** Jellyfin Web: taken at the fast interval after joining. */
export const SYNCPLAY_CLOCK_FAST_SAMPLES = 3;
export const SYNCPLAY_CLOCK_FAST_INTERVAL_MS = 1_000;
export const SYNCPLAY_CLOCK_INTERVAL_MS = 60_000;

export const SYNCPLAY_DRIFT_THRESHOLD_TICKS = TICKS_PER_SECOND * 0.75;
/** The decoder is still settling right after a command. */
export const SYNCPLAY_DRIFT_GRACE_MS = 1_500;
export const SYNCPLAY_DRIFT_COOLDOWN_MS = 3_000;

/**
 * mpv reports loading on every seek, a late Unpause's catch-up included, and
 * each Buffering report pauses the whole group.
 */
export const SYNCPLAY_BUFFERING_REPORT_DELAY_MS = 250;

/**
 * A group left without the user asking (background, PiP closed, socket lost)
 * is rejoined within this; later, reopening the app should not start a player.
 */
export const SYNCPLAY_RESUME_WINDOW_MS = 30 * 60_000;

export const SYNCPLAY_QUEUE_POSTER_WIDTH = 40;

/** Jellyfin Web's own "play all" limit. */
export const SYNCPLAY_QUEUE_ADD_LIMIT = 300;

/** Ids go in the query string, 37 bytes each; proxies refuse lines past 8 KB. */
export const SYNCPLAY_ITEM_LOOKUP_CHUNK = 100;

/**
 * The TV sheet's route exit, with margin: a player presented while a modal
 * route is still closing lands under it or not at all.
 */
export const SYNCPLAY_TV_SHEET_DISMISS_MS = 350;
