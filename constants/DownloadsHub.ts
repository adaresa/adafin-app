import { MANHWA_DOWNLOAD_NEXT_COUNT } from "./Manhwa";

/** Unfinished units kept after the furthest finished one downloaded. */
export const SMART_DOWNLOAD_KEEP_EPISODES = 2;
export const SMART_DOWNLOAD_KEEP_CHAPTERS = MANHWA_DOWNLOAD_NEXT_COUNT;
/** One request per show with downloads; finishing an episode asks at once. */
export const SMART_DOWNLOAD_RECHECK_MS = 10 * 60 * 1000;
/**
 * The socket breaks before NetInfo reports a network change, so a failure this
 * close before one is taken for it and retried by itself.
 */
export const VIDEO_FAILURE_NETWORK_WINDOW_MS = 30_000;
/** Moving average: neither jumpy nor slow to follow a change. */
export const DOWNLOAD_SPEED_WINDOW_MS = 5_000;
export const DOWNLOAD_SPEED_REFRESH_MS = 1_000;
/** A pause restarts a video from 0, and NetInfo flickers. */
export const WIFI_GUARD_SETTLE_MS = 3_000;
/** The oldest go first. */
export const FAILED_VIDEO_DOWNLOADS_LIMIT = 50;

export const DOWNLOAD_QUALITY_STORAGE_KEY = "adafin.downloads.quality.v1";
export const SMART_DOWNLOADS_STORAGE_KEY = "adafin.downloads.smart.v1";
/** Taken off the network by the hub, waiting for Wi-Fi. */
export const PARKED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.parked.v1";
export const FAILED_VIDEO_DOWNLOADS_STORAGE_KEY = "adafin.downloads.failed.v1";
