import { MANHWA_DOWNLOAD_NEXT_COUNT } from "./Manhwa";

/**
 * Smart downloads (`features/downloads/`) keep this many unfinished units after
 * the furthest finished one downloaded: the next 2 episodes, the next 5
 * chapters.
 */
export const SMART_DOWNLOAD_KEEP_EPISODES = 2;
export const SMART_DOWNLOAD_KEEP_CHAPTERS = MANHWA_DOWNLOAD_NEXT_COUNT;
/**
 * How long a show's episode list counts as fresh for the smart-downloads pass
 * (it asks the server once per show with downloads, on foreground and
 * reconnect); a finished episode on this device asks again at once.
 */
export const SMART_DOWNLOAD_RECHECK_MS = 10 * 60 * 1000;
/**
 * A video failure this close before the phone leaves Wi-Fi (or loses the
 * network) is taken for the network going away: the socket breaks before
 * NetInfo reports the change. It then waits and is retried by itself.
 */
export const VIDEO_FAILURE_NETWORK_WINDOW_MS = 30_000;
/**
 * Downloads' speed is the bytes moved over this window (a moving average), so
 * it neither jumps with each progress event nor lags a change for long.
 */
export const DOWNLOAD_SPEED_WINDOW_MS = 5_000;
/** How often Downloads redraws the speed while something downloads. */
export const DOWNLOAD_SPEED_REFRESH_MS = 1_000;
/**
 * How long a network has to stay metered before the JS guard takes video
 * downloads off it (a pause restarts a video from 0; NetInfo flickers).
 */
export const WIFI_GUARD_SETTLE_MS = 3_000;
/** Video failures kept for Retry in Downloads; the oldest go first. */
export const FAILED_VIDEO_DOWNLOADS_LIMIT = 50;

/** Smart downloads on or off. */
export const SMART_DOWNLOADS_STORAGE_KEY = "adafin.downloads.smart.v1";
/** Video downloads the hub took off the network (paused, waiting for Wi-Fi). */
export const PARKED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.parked.v1";
/** Video downloads that failed, kept for Retry. */
export const FAILED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.failed.v1";
