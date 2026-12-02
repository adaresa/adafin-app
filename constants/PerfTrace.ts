/**
 * The performance trace (utils/perf/trace.ts). On only in builds made with
 * EXPO_PUBLIC_PERF_TRACE=1 (eas.json's `preview` and `development` profiles);
 * a production build never records anything.
 */
export const PERF_TRACE_ENABLED = process.env.EXPO_PUBLIC_PERF_TRACE === "1";

/** MMKV key of the finished results, kept across launches for cold starts. */
export const PERF_TRACE_STORAGE_KEY = "perf.trace.v1";

/** Results kept per kind (spans, memory, frames); the oldest go first. */
export const PERF_TRACE_MAX_RESULTS = 200;

/** Requests remembered while no span is open, or in flight. */
export const PERF_TRACE_MAX_REQUESTS = 500;

/**
 * A request still open after this long is taken as one whose end was never
 * seen (a cancelled fetch can settle neither way) and stops counting.
 */
export const PERF_TRACE_STALE_REQUEST_MS = 30_000;

/** Requests listed in one span's result, the longest first. */
export const PERF_TRACE_REQUESTS_PER_SPAN = 12;

/** The tag of the line each result writes to the console (Android: logcat). */
export const PERF_TRACE_LOG_TAG = "AdafinPerf";

/** How long one frame count runs, from the trace screen. */
export const PERF_FRAME_COUNT_SECONDS = 10;
