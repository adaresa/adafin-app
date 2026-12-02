import { useEffect, useMemo, useState } from "react";
import { DOWNLOAD_SPEED_REFRESH_MS } from "@/constants/DownloadsHub";
import type { HubJob } from "./model";
import { SpeedMeter, secondsLeft } from "./speed";

/** One meter for the app: the samples outlive the screen's remounts. */
const meter = new SpeedMeter();

export interface JobRate {
  /** Bytes per second. */
  speed: number;
  secondsLeft?: number;
}

/**
 * The smoothed speed of every running job, and their sum for the header.
 * Only downloading jobs have one: a queued, paused or waiting job shows none.
 */
export const useDownloadRates = (jobs: readonly HubJob[]) => {
  const running = useMemo(
    () => jobs.filter((job) => job.state === "downloading" && job.bytes),
    [jobs],
  );
  const [now, setNow] = useState(() => Date.now());

  // Each new count is a sample; the meter keeps only running jobs.
  useEffect(() => {
    const at = Date.now();
    for (const job of running) {
      if (job.bytes) meter.sample(job.key, job.bytes.done, at);
    }
    meter.keepOnly(new Set(running.map((job) => job.key)));
  }, [running]);

  // A transfer can go quiet between events; the figure should follow.
  const active = running.length > 0;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(
      () => setNow(Date.now()),
      DOWNLOAD_SPEED_REFRESH_MS,
    );
    return () => clearInterval(timer);
  }, [active]);

  return useMemo(() => {
    const rates = new Map<string, JobRate>();
    let total = 0;
    for (const job of running) {
      const speed = meter.rate(job.key, now);
      if (speed === undefined) continue;
      rates.set(job.key, { speed, secondsLeft: secondsLeft(job.bytes, speed) });
      total += speed;
    }
    return { rates, total: rates.size > 0 ? total : undefined };
    // `running` re-renders the figure with new samples, `now` between them.
  }, [running, now]);
};
