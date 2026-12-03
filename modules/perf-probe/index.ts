import { Platform, requireNativeModule } from "expo-modules-core";

export type FrameCount = {
  seconds: number;
  frames: number;
  dropped: number;
  longestFrameMs: number;
  frameIntervalMs: number;
};

type PerfProbeNativeModule = {
  msSinceProcessStart(): number;
  isPrewarmed(): boolean;
  memoryFootprintBytes(): number;
  startFrameCount(): Promise<void>;
  stopFrameCount(): Promise<FrameCount>;
};

// For the performance trace only (utils/perf/trace.ts). Wrapped so a build
// without the module, or a test, reads "unknown" instead of throwing.
const PerfProbe: PerfProbeNativeModule | null = (() => {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  try {
    return requireNativeModule<PerfProbeNativeModule>("PerfProbe");
  } catch {
    return null;
  }
})();

/** Milliseconds since this process started, or undefined when unknown. */
export const msSinceProcessStart = (): number | undefined => {
  const value = PerfProbe?.msSinceProcessStart();
  return value !== undefined && value >= 0 ? value : undefined;
};

/** Whether iOS launched the app ahead of the user's tap. */
export const isPrewarmed = (): boolean => PerfProbe?.isPrewarmed() ?? false;

/** The process's memory (iOS: footprint; Android: total PSS), or 0 when unknown. */
export const memoryFootprintBytes = (): number =>
  PerfProbe?.memoryFootprintBytes() ?? 0;

export const startFrameCount = (): Promise<void> =>
  PerfProbe?.startFrameCount() ?? Promise.resolve();

export const stopFrameCount = (): Promise<FrameCount | null> =>
  PerfProbe?.stopFrameCount() ?? Promise.resolve(null);
