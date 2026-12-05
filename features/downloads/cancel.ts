import type { HubJob } from "./model";

/** Where each kind of pending download's transfer and partial files go. */
export interface CancelTargets {
  /** The chapter engine: stops the running chapter, deletes its pages and record. */
  removeChapter(bookId: string): Promise<void>;
  isParked(itemId: string): boolean;
  /** A paused or Wi-Fi-held video: its record and partial files. */
  cancelParked(itemId: string): void;
  /** A failed video kept for Retry; the engine already deleted its files. */
  forgetFailed(itemId: string): boolean;
  /** The video engine: the native transfer, its record and partial files. */
  cancelVideo(itemId: string): Promise<void>;
}

/** Stops a pending download wherever it is and leaves nothing of it behind. */
export const cancelJob = async (
  job: HubJob,
  targets: CancelTargets,
): Promise<void> => {
  if (job.engine === "chapter") return targets.removeChapter(job.unitId);
  if (targets.isParked(job.unitId)) return targets.cancelParked(job.unitId);
  if (job.state === "failed" && targets.forgetFailed(job.unitId)) return;
  await targets.cancelVideo(job.unitId);
};
