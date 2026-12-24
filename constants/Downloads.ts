export const DOWNLOAD_TICKS_PER_SECOND = 10_000_000;
export const DOWNLOAD_BITS_PER_BYTE = 8;
// Room for the container and metadata in transcoded estimates.
export const DOWNLOAD_SIZE_OVERHEAD = 1.1;

// A direct download below this share of its source's Size was cut. Not 1: Size is what the last
// library scan saw, and a smaller file may have replaced the source since.
export const DOWNLOAD_MIN_COMPLETION_FRACTION = 0.5;
// A transcode that ends between two fragments was cut when it lacks more than both of these. A
// runtime is that of the source's longest track, which can outlast the picture and the one audio
// track kept. Generous: a late cut that passes costs a new download, a whole file taken for a cut
// one is deleted at every attempt.
export const DOWNLOAD_MISSING_MEDIA_SECONDS = 5;
export const DOWNLOAD_MISSING_MEDIA_FRACTION = 0.5;
// Boxes looked at before a file is left unchecked, so the check cannot hold the JS thread.
export const DOWNLOAD_MEDIA_MAX_BOXES = 40_000;
// Headers are kilobytes; a damaged file can claim gigabytes, and running out of memory would kill
// the app at every launch.
export const DOWNLOAD_MEDIA_MAX_BOX_BYTES = 16 * 1024 * 1024;

// Writer and cleanup both use the builders in providers/Downloads/utils.ts, so a
// rename cannot leave the cleanup looking for the old name.
export const DOWNLOAD_SUBTITLE_INFIX = "_subtitle_";
export const DOWNLOAD_TRICKPLAY_DIR_SUFFIX = "_trickplay";
// Mirrors Android's staging file (OkHttpDownloadManager.kt), which owns the value.
export const DOWNLOAD_PART_FILE_SUFFIX = ".part";

// The Toaster's four seconds are too short to read the why and the what-to-do.
export const DOWNLOAD_FAILURE_TOAST_DURATION_MS = 8000;

// So the failed card's error is seen before it goes.
export const FAILED_DOWNLOAD_CARD_REMOVAL_DELAY_MS = 3000;

// Per user, waiting to be pushed (utils/offlineProgressQueue.ts).
export const OFFLINE_PROGRESS_PENDING_KEY = "offlineProgressPending";

// A request that never settles would keep the sync off until the app restarts.
export const OFFLINE_PROGRESS_SYNC_TIMEOUT_MS = 60_000;

// Ids travel in the query string: 100 stay under 4 KB, which every proxy takes.
export const DOWNLOAD_STATE_PULL_CHUNK = 100;

// Progress comes in bursts: a much shorter window reads a lull as a collapse, a
// longer one is slow to show a real change.
export const DOWNLOAD_SPEED_WINDOW_MS = 15_000;
// One burst over half a second would show a rate the download never keeps.
export const DOWNLOAD_SPEED_MIN_ELAPSED_MS = 2_000;
export const DOWNLOAD_STALL_AFTER_MS = 15_000;
// 1 GB/s; above it is a bogus spike from a bad timestamp or byte jump.
export const DOWNLOAD_SPEED_MAX_BYTES_PER_SECOND = 1024 * 1024 * 1024;
// Lower dampens jumpy ETAs between bursts but follows real changes slower.
export const DOWNLOAD_ETA_EMA_ALPHA = 0.2;
// Past this divergence the ETA snaps, so it never contradicts the shown speed.
export const DOWNLOAD_ETA_EMA_RESET_RATIO = 2;
