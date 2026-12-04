/** Only builds with EXPO_PUBLIC_PERF_TRACE=1 (eas.json `preview`, `development`). */
export const PERF_TRACE_ENABLED = process.env.EXPO_PUBLIC_PERF_TRACE === "1";

/** Kept across launches for cold starts. */
export const PERF_TRACE_STORAGE_KEY = "perf.trace.v1";

/** Per kind (spans, memory, frames); the oldest go first. */
export const PERF_TRACE_MAX_RESULTS = 200;

export const PERF_TRACE_MAX_REQUESTS = 500;

/** A cancelled fetch can settle neither way, so an old open request stops counting. */
export const PERF_TRACE_STALE_REQUEST_MS = 30_000;

export const PERF_TRACE_REQUESTS_PER_SPAN = 12;

/** Logcat on Android. */
export const PERF_TRACE_LOG_TAG = "AdafinPerf";

export const PERF_FRAME_COUNT_SECONDS = 10;
