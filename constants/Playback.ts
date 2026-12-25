import { MAX_BITRATE_KEY } from "@/constants/Bitrate";

/**
 * Periodic progress report cadence, shared by the JS and native players. Pause,
 * resume and seeks report on their own; this keeps Now Playing and resume fresh.
 */
export const PROGRESS_REPORT_INTERVAL = 10_000;

/**
 * Each queued item carries its media sources, so the request that builds the
 * queue, which playback waits on, grows with it.
 */
export const PLAY_QUEUE_MAX_ITEMS = 100;

/** Two rounds of the 5 s sessions poll for the other client to confirm a mode. */
export const REMOTE_MODE_CONFIRM_TIMEOUT = 10_000;

/** Each poll costs a request to /Sessions, and transcode progress moves slowly. */
export const TRANSCODE_PROGRESS_POLL_INTERVAL = 5_000;

/** Media time left when the next-episode countdown starts in both players. */
export const NEXT_EPISODE_COUNTDOWN_MS = 10_000;

/**
 * Reports go out one at a time and the SDK has no timeout, so one request that
 * never settles would otherwise hold every later report, the Stop included.
 */
export const PLAYBACK_REPORT_TIMEOUT_MS = 15_000;

/**
 * The server counts one reference per negotiation on a shared Live TV stream and
 * every close it answers takes one off, so a close is resent only when no answer
 * came. The delay doubles before each later retry.
 */
export const LIVE_STREAM_CLOSE_ATTEMPTS = 3;
export const LIVE_STREAM_CLOSE_RETRY_DELAY_MS = 2_000;

export type Bitrate = {
  key: string;
  value: number | undefined;
};

/** Streaming caps, highest first, for downloads and the pickers after Auto. */
export const BITRATES: Bitrate[] = [
  { key: MAX_BITRATE_KEY, value: undefined },
  { key: "8 Mb/s", value: 8_000_000 },
  { key: "4 Mb/s", value: 4_000_000 },
  { key: "2 Mb/s", value: 2_000_000 },
  { key: "1 Mb/s", value: 1_000_000 },
  { key: "500 Kb/s", value: 500_000 },
  { key: "250 Kb/s", value: 250_000 },
];

/**
 * A remote volume step sets the system volume asynchronously, so the next step
 * starts from it until this quiet time passes.
 */
export const REMOTE_VOLUME_STEP_SETTLE_MS = 1000;

/** Keeps the system volume indicator from coming up on the swipe's last change. */
export const VOLUME_SWIPE_INDICATOR_RELEASE_MS = 500;

/**
 * iOS refuses to present a player until the previous one's cross-dissolve ends,
 * a few hundred ms after onDismiss. Past this the present goes ahead anyway.
 */
export const NATIVE_PLAYER_CLOSE_WAIT_MS = 2_000;
export const NATIVE_PLAYER_CLOSE_POLL_MS = 50;

/** Under Paths.cache, emptied for every new player. */
export const SUBTITLE_PREFETCH_CACHE_DIR = "subtitles";
/** A cancelled transfer's staging file is swept once more after this. */
export const SUBTITLE_PREFETCH_LATE_SWEEP_MS = 60_000;

/**
 * Sidecar subtitle budgets: the total bounds the next-episode warm, the
 * per-subtitle cap stops one dead sidecar starving the rest. Nothing before the
 * first frame waits on them, so they allow for server-side extraction.
 */
export const SUBTITLE_BACKGROUND_BUDGET_MS = 20_000;
export const SUBTITLE_BACKGROUND_PER_SUBTITLE_MS = 10_000;

/** Refetched after the server's played state changed under them. */
export const PLAYBACK_PROGRESS_QUERY_KEYS: readonly (readonly string[])[] = [
  ["item"],
  ["resumeItems"],
  ["continueWatching"],
  ["nextUp-all"],
  ["nextUp"],
  ["episodes"],
  ["seasons"],
  // A show's page: its Watched state, progress and what Play starts.
  ["series"],
  ["AllEpisodes"],
  ["home"],
  ["downloadedItems"],
  // Shows watched state and never goes stale by itself.
  ["similarItems"],
];

/** The named subtitle sizes; anything between is set in the player or under Advanced. */
export const SUBTITLE_SIZE_PRESETS = [
  { size: 0.8, labelKey: "home.settings.subtitles.sizes.small" },
  { size: 1, labelKey: "home.settings.subtitles.sizes.medium" },
  { size: 1.3, labelKey: "home.settings.subtitles.sizes.large" },
  { size: 1.6, labelKey: "home.settings.subtitles.sizes.extra_large" },
] as const;

/** What the player's own subtitle size control reaches. */
export const SUBTITLE_SIZE = { min: 0.1, max: 3, step: 0.1 } as const;

/** Seconds the player can move the subtitles: further off, they belong to another file. */
export const SUBTITLE_TIMING = { min: -10, max: 10, step: 0.25 } as const;

export const SLEEP_TIMER_MINUTES = [15, 30, 45, 60, 90] as const;
