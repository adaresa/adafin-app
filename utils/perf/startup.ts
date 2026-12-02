/**
 * The cold start, for the performance trace: from the process starting to
 * Home showing its first rows. `index.ts` imports this first, so the span
 * opens as soon as JavaScript runs; the native part of the launch before that
 * is read from the process's own start time and counted as `preMs`.
 *
 * A launch the user did not wait for is left out: an iOS prewarmed launch,
 * and a process that was already running when Home first drew (a warm start
 * draws nothing new).
 */
import { perfTrace } from "./trace";

// Required only with the trace on: a production launch never touches it.
const probe = () =>
  require("@/modules/perf-probe") as typeof import("@/modules/perf-probe");

let homeRecorded = false;

if (perfTrace) {
  const { isPrewarmed, msSinceProcessStart } = probe();
  const sinceProcessStart = msSinceProcessStart();
  if (!isPrewarmed()) {
    perfTrace.begin(
      "startup",
      { nativeKnown: sinceProcessStart !== undefined },
      perfTrace.startedAt,
      sinceProcessStart ?? 0,
    );
  }
}

/** Records the app's memory now, under a label. */
export const perfMemorySample = (label: string) => {
  if (perfTrace) perfTrace.memory(label, probe().memoryFootprintBytes());
};

/**
 * Home drew its first rows (not skeletons). Called by Home after the commit,
 * on the next frame; only the first call of a process counts.
 */
export const perfHomeShown = () => {
  if (!perfTrace || homeRecorded) return;
  homeRecorded = true;
  perfTrace.end("startup");
  perfMemorySample("home-shown");
};
