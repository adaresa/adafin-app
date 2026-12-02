/**
 * Download speed for Downloads (Kasper, M12 review): bytes over a moving
 * window of a few seconds per job, so the figure follows the transfer without
 * jumping with each progress event (native sends video's every 500 ms,
 * chapters move a page at a time). Pure, with the clock passed in.
 */
import { DOWNLOAD_SPEED_WINDOW_MS } from "@/adafin/constants";

interface Sample {
  at: number;
  bytes: number;
}

/** Below this span the first samples say more about timing than speed. */
const MIN_SPAN_MS = 1_000;

export class SpeedMeter {
  readonly #samples = new Map<string, Sample[]>();
  readonly #windowMs: number;

  constructor(windowMs: number = DOWNLOAD_SPEED_WINDOW_MS) {
    this.#windowMs = windowMs;
  }

  /** The bytes a job has at `now`. A count that went back starts over. */
  sample(key: string, bytes: number, now: number) {
    const samples = this.#samples.get(key) ?? [];
    const last = samples[samples.length - 1];
    if (last && bytes < last.bytes) samples.length = 0;
    if (!last || bytes !== last.bytes || now - last.at >= MIN_SPAN_MS) {
      samples.push({ at: now, bytes });
    }
    // One sample just outside the window anchors the oldest edge.
    while (samples.length > 2 && now - samples[1].at > this.#windowMs) {
      samples.shift();
    }
    this.#samples.set(key, samples);
  }

  /**
   * Bytes per second over the window up to `now`; undefined until there is a
   * second's worth of samples, and once none has come for a whole window
   * (stalled: better no figure than an old one).
   */
  rate(key: string, now: number): number | undefined {
    const samples = this.#samples.get(key);
    if (!samples || samples.length < 2) return undefined;
    const last = samples[samples.length - 1];
    if (now - last.at > this.#windowMs) return undefined;
    const first = samples[0];
    const span = Math.max(now, last.at) - first.at;
    if (span < MIN_SPAN_MS) return undefined;
    return ((last.bytes - first.bytes) * 1000) / span;
  }

  /** Drops every job but these. */
  keepOnly(keys: ReadonlySet<string>) {
    for (const key of this.#samples.keys()) {
      if (!keys.has(key)) this.#samples.delete(key);
    }
  }
}

/** Seconds left at `rate`, when both sides are known and it moves. */
export const secondsLeft = (
  bytes: { done: number; total?: number } | undefined,
  rate: number | undefined,
): number | undefined => {
  if (!bytes?.total || !rate || rate <= 0) return undefined;
  return Math.max(0, (bytes.total - bytes.done) / rate);
};
