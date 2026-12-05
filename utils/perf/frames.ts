/**
 * The native counter sees the UI thread's frames, a requestAnimationFrame
 * loop how often JavaScript got to run: dropped native frames are visible
 * jank, dropped JavaScript frames only late updates.
 */
import type { FrameCount } from "@/modules/perf-probe";
import { type FrameSample, perfTrace } from "./trace";

const round1 = (value: number) => Math.round(value * 10) / 10;

export const frameSample = (
  label: string,
  native: FrameCount,
  jsFrames: number,
): Omit<FrameSample, "at"> => {
  const expected = native.frames + native.dropped;
  const jsExpected =
    native.frameIntervalMs > 0
      ? Math.round((native.seconds * 1000) / native.frameIntervalMs)
      : undefined;
  return {
    label,
    seconds: round1(native.seconds),
    frames: native.frames,
    dropped: native.dropped,
    droppedPct: expected > 0 ? round1((100 * native.dropped) / expected) : 0,
    longestFrameMs: round1(native.longestFrameMs),
    jsFrames,
    ...(jsExpected === undefined
      ? {}
      : { jsDropped: Math.max(0, jsExpected - jsFrames) }),
  };
};

/** The caller scrolls the screen being measured meanwhile. */
export const countFrames = async (
  label: string,
  seconds: number,
): Promise<Omit<FrameSample, "at"> | undefined> => {
  if (!perfTrace) return undefined;
  const probe =
    require("@/modules/perf-probe") as typeof import("@/modules/perf-probe");
  let jsFrames = 0;
  let running = true;
  const loop = () => {
    if (!running) return;
    jsFrames += 1;
    requestAnimationFrame(loop);
  };
  await probe.startFrameCount();
  requestAnimationFrame(loop);
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  running = false;
  const native = await probe.stopFrameCount();
  if (!native) return undefined;
  const sample = frameSample(label, native, jsFrames);
  perfTrace.frames(sample);
  return sample;
};
