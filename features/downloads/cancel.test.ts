import { type CancelTargets, cancelJob } from "./cancel";
import type { HubJob } from "./model";

const job = (overrides: Partial<HubJob>): HubJob => ({
  key: "video:item-1",
  engine: "video",
  unitId: "item-1",
  titleId: "show-1",
  kind: "episode",
  title: "Show",
  state: "downloading",
  progress: 0.4,
  queuedAt: 0,
  ...overrides,
});

const targets = ({
  parked = false,
  failed = false,
}: {
  parked?: boolean;
  failed?: boolean;
} = {}) => {
  const calls: string[] = [];
  const t: CancelTargets = {
    removeChapter: async (id) => {
      calls.push(`removeChapter:${id}`);
    },
    isParked: () => parked,
    cancelParked: (id) => {
      calls.push(`cancelParked:${id}`);
    },
    forgetFailed: (id) => {
      if (failed) calls.push(`forgetFailed:${id}`);
      return failed;
    },
    cancelVideo: async (id) => {
      calls.push(`cancelVideo:${id}`);
    },
  };
  return { t, calls };
};

describe("cancelJob", () => {
  it.each(["downloading", "queued", "paused", "failed"] as const)(
    "removes a %s chapter through its engine, pages and all",
    async (state) => {
      const { t, calls } = targets({ parked: true, failed: true });
      await cancelJob(
        job({ engine: "chapter", unitId: "book-1", kind: "chapter", state }),
        t,
      );
      expect(calls).toEqual(["removeChapter:book-1"]);
    },
  );

  it("stops a running video's transfer and deletes its partial files", async () => {
    const { t, calls } = targets();
    await cancelJob(job({ state: "downloading" }), t);
    expect(calls).toEqual(["cancelVideo:item-1"]);
  });

  it("drops a paused video's parked record and files, with no transfer to stop", async () => {
    const { t, calls } = targets({ parked: true });
    await cancelJob(job({ state: "paused" }), t);
    expect(calls).toEqual(["cancelParked:item-1"]);
  });

  it("forgets a failed video kept for Retry", async () => {
    const { t, calls } = targets({ failed: true });
    await cancelJob(job({ state: "failed" }), t);
    expect(calls).toEqual(["forgetFailed:item-1"]);
  });

  it("asks the engine about a failed video it still holds", async () => {
    const { t, calls } = targets();
    await cancelJob(job({ state: "failed" }), t);
    expect(calls).toEqual(["cancelVideo:item-1"]);
  });
});
