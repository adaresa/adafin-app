import { Redirect } from "expo-router";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";

/**
 * The performance trace's results (features/settings/PerfTraceScreen.tsx),
 * in builds made with the trace on only. Any other build never loads the
 * screen's module.
 */
export default function PerfTraceRoute() {
  if (!PERF_TRACE_ENABLED) return <Redirect href='/' />;
  const { PerfTraceScreen } =
    require("@/features/settings/PerfTraceScreen") as typeof import("@/features/settings/PerfTraceScreen");
  return <PerfTraceScreen />;
}
