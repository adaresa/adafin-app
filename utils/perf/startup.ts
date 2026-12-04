/**
 * The cold start, from the process starting to Home's first rows. `index.ts`
 * imports this first; the native launch before it counts as `preMs`. An iOS
 * prewarmed launch is left out.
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

export const perfMemorySample = (label: string) => {
  if (perfTrace) perfTrace.memory(label, probe().memoryFootprintBytes());
};

/** Home drew its first rows (not skeletons); only the first call of a process counts. */
export const perfHomeShown = () => {
  if (!perfTrace || homeRecorded) return;
  homeRecorded = true;
  perfTrace.end("startup");
  perfMemorySample("home-shown");
};
