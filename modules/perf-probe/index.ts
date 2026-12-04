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

// A build without the module, or a test, reads unknown instead of throwing.
const PerfProbe: PerfProbeNativeModule | null = (() => {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  try {
    return requireNativeModule<PerfProbeNativeModule>("PerfProbe");
  } catch {
    return null;
  }
})();

export const msSinceProcessStart = (): number | undefined => {
  const value = PerfProbe?.msSinceProcessStart();
  return value !== undefined && value >= 0 ? value : undefined;
};

/** Whether iOS launched the app ahead of the user's tap. */
export const isPrewarmed = (): boolean => PerfProbe?.isPrewarmed() ?? false;

/** iOS: footprint; Android: total PSS; 0 when unknown. */
export const memoryFootprintBytes = (): number =>
  PerfProbe?.memoryFootprintBytes() ?? 0;

export const startFrameCount = (): Promise<void> =>
  PerfProbe?.startFrameCount() ?? Promise.resolve();

export const stopFrameCount = (): Promise<FrameCount | null> =>
  PerfProbe?.stopFrameCount() ?? Promise.resolve(null);
