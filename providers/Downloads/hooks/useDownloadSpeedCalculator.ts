import {
  DOWNLOAD_ETA_EMA_ALPHA,
  DOWNLOAD_ETA_EMA_RESET_RATIO,
  DOWNLOAD_SPEED_MAX_BYTES_PER_SECOND,
  DOWNLOAD_SPEED_MIN_ELAPSED_MS,
  DOWNLOAD_SPEED_WINDOW_MS,
} from "@/constants/Downloads";

interface SpeedDataPoint {
  timestamp: number;
  bytesDownloaded: number;
}

const dataPoints = new Map<string, SpeedDataPoint[]>();

function isValidBytes(bytes: number): boolean {
  return typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0;
}

function isValidTimestamp(timestamp: number): boolean {
  return (
    typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0
  );
}

export function addSpeedDataPoint(
  processId: string,
  bytesDownloaded: number,
): void {
  if (!isValidBytes(bytesDownloaded)) {
    console.warn(
      `[SpeedCalc] Invalid bytes value for ${processId}: ${bytesDownloaded}`,
    );
    return;
  }

  const now = Date.now();

  if (!isValidTimestamp(now)) {
    console.warn(`[SpeedCalc] Invalid timestamp: ${now}`);
    return;
  }

  if (!dataPoints.has(processId)) {
    dataPoints.set(processId, []);
  }

  const points = dataPoints.get(processId)!;

  if (points.length > 0) {
    const lastPoint = points[points.length - 1];
    if (bytesDownloaded < lastPoint.bytesDownloaded) {
      console.warn(
        `[SpeedCalc] Bytes decreased for ${processId}: ${lastPoint.bytesDownloaded} -> ${bytesDownloaded}. Resetting.`,
      );
      points.length = 0;
      emaETA.delete(processId);
    }
  }

  points.push({
    timestamp: now,
    bytesDownloaded,
  });

  const cutoffTime = now - DOWNLOAD_SPEED_WINDOW_MS;
  let evicted = false;
  while (points.length > 0 && points[0].timestamp < cutoffTime) {
    points.shift();
    evicted = true;
  }
  if (evicted && points.length === 1) {
    emaETA.delete(processId);
  }
}

// Bytes over elapsed time, not an average of gaps: progress arrives in bursts.
export function calculateSpeed(processId: string): number | undefined {
  const points = dataPoints.get(processId);

  // Trusted by the time span, not the event count: native reports only when bytes arrive, so a
  // slow transcode sends few.
  if (!points || points.length < 2) {
    return undefined;
  }

  const oldest = points[0];
  const newest = points[points.length - 1];

  // Points are validated on the way in and never decrease (a drop resets them),
  // so the delta is finite and not negative.
  const timeDelta = (newest.timestamp - oldest.timestamp) / 1000; // seconds
  const bytesDelta = newest.bytesDownloaded - oldest.bytesDownloaded;

  if (timeDelta * 1000 < DOWNLOAD_SPEED_MIN_ELAPSED_MS) {
    return undefined;
  }

  const speed = bytesDelta / timeDelta; // bytes per second

  if (speed > DOWNLOAD_SPEED_MAX_BYTES_PER_SECOND) {
    console.warn(`[SpeedCalc] Unrealistic speed for ${processId}: ${speed}`);
    return undefined;
  }

  return speed;
}

export function calculateETA(
  processId: string,
  bytesDownloaded: number,
  totalBytes: number,
): number | undefined {
  const speed = calculateSpeed(processId);

  if (!speed || speed <= 0 || !totalBytes || totalBytes <= 0) {
    return undefined;
  }

  const bytesRemaining = totalBytes - bytesDownloaded;
  if (bytesRemaining <= 0) {
    return 0;
  }

  const secondsRemaining = bytesRemaining / speed;

  if (!Number.isFinite(secondsRemaining) || secondsRemaining < 0) {
    return undefined;
  }

  return secondsRemaining;
}

// ETA smoothed with an exponential moving average, so it does not jump.
const emaETA = new Map<string, number>();

export function calculateSmoothedETA(
  processId: string,
  bytesDownloaded: number,
  totalBytes: number,
): number | undefined {
  const currentETA = calculateETA(processId, bytesDownloaded, totalBytes);

  if (currentETA === undefined) {
    return undefined;
  }

  const previousEma = emaETA.get(processId);

  if (
    previousEma === undefined ||
    previousEma > currentETA * DOWNLOAD_ETA_EMA_RESET_RATIO ||
    currentETA > previousEma * DOWNLOAD_ETA_EMA_RESET_RATIO
  ) {
    emaETA.set(processId, currentETA);
    return currentETA;
  }

  // Lower alpha: smoother but slower to respond.
  const smoothed =
    DOWNLOAD_ETA_EMA_ALPHA * currentETA +
    (1 - DOWNLOAD_ETA_EMA_ALPHA) * previousEma;

  emaETA.set(processId, smoothed);
  return smoothed;
}

export function clearSpeedData(processId: string): void {
  dataPoints.delete(processId);
  emaETA.delete(processId);
}

export function resetAllSpeedData(): void {
  dataPoints.clear();
  emaETA.clear();
}

export function getSpeedDataDebug(
  processId: string,
): SpeedDataPoint[] | undefined {
  return dataPoints.get(processId);
}
