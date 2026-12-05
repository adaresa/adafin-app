// Per-job speed over a moving window, so it does not jump with each event.
import { DOWNLOAD_SPEED_WINDOW_MS } from "@/constants/DownloadsHub";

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

  /** A count that went back starts over. */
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
   * Undefined until a second's worth of samples, and once none came for a whole
   * window (stalled).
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

  keepOnly(keys: ReadonlySet<string>) {
    for (const key of this.#samples.keys()) {
      if (!keys.has(key)) this.#samples.delete(key);
    }
  }
}

export const secondsLeft = (
  bytes: { done: number; total?: number } | undefined,
  rate: number | undefined,
): number | undefined => {
  if (!bytes?.total || !rate || rate <= 0) return undefined;
  return Math.max(0, (bytes.total - bytes.done) / rate);
};
