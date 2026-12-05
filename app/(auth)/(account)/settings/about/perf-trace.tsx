import { Redirect } from "expo-router";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";

/** The performance trace's results, in builds made with the trace on only. */
export default function PerfTraceRoute() {
  if (!PERF_TRACE_ENABLED) return <Redirect href='/' />;
  const { PerfTraceScreen } =
    require("@/features/settings/PerfTraceScreen") as typeof import("@/features/settings/PerfTraceScreen");
  return <PerfTraceScreen />;
}
