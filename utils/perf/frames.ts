/**
 * Frame counts for the performance trace: how smooth a scroll is. The native
 * counter sees the main (UI) thread's frames; a requestAnimationFrame loop in
 * the same window sees how often JavaScript got to run. A scroll that drops
 * native frames is janky to the eye; one that drops only JavaScript frames
 * scrolls smoothly but updates late.
 */
import type { FrameCount } from "@/modules/perf-probe";
import { type FrameSample, perfTrace } from "./trace";

const round1 = (value: number) => Math.round(value * 10) / 10;

/** One window's sample, from the native count and the JavaScript frames seen. */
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

/**
 * Counts frames for `seconds`, then records them under `label`. The caller
 * scrolls the screen being measured meanwhile.
 */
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
