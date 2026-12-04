import type { NativePlayerProgressPayload } from "@/modules/mpv-player";

export type ProgressTickSession = {
  positionMs: number;
  lastProgressReportAt: number;
  hasPlaybackStarted: boolean;
};

export type ProgressTick = Pick<
  NativePlayerProgressPayload,
  "position" | "didSeek" | "trackingOnly"
>;

// True when the tick should be reported. A seek's trackingOnly tick carries the
// target, not where mpv landed: reported, it would beat the keyframe-snapped one.
export function applyProgressTick(
  session: ProgressTickSession,
  tick: ProgressTick,
  now: number,
  intervalMs: number,
): boolean {
  session.positionMs = tick.position * 1000;
  if (tick.trackingOnly === true) return false;
  const due =
    tick.didSeek === true || now - session.lastProgressReportAt >= intervalMs;
  if (!due || !session.hasPlaybackStarted) return false;
  session.lastProgressReportAt = now;
  return true;
}
