import type { HubJob } from "./model";

export interface ResumeTargets {
  /** Holds one download as the user's own pause. */
  pause(job: HubJob): Promise<void>;
  liftPauseAll(): void;
  resumeChapter(bookId: string): unknown;
  resumeVideo(itemId: string): Promise<unknown>;
}

/**
 * Resumes a row's downloads together. Under Pause all that means "these now":
 * it is lifted and every other download paused. One call for the whole row:
 * asked one by one, each job would pause the ones resumed before it.
 */
export const resumeJobs = async (
  picked: readonly HubJob[],
  { pausedAll, all }: { pausedAll: boolean; all: readonly HubJob[] },
  targets: ResumeTargets,
): Promise<void> => {
  if (pausedAll) {
    const keys = new Set(picked.map((job) => job.key));
    for (const other of all) {
      if (keys.has(other.key) || other.state === "failed") continue;
      await targets.pause(other);
    }
    targets.liftPauseAll();
  }
  for (const job of picked) {
    if (job.engine === "chapter") await targets.resumeChapter(job.unitId);
    else await targets.resumeVideo(job.unitId);
  }
};
