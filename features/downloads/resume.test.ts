import type { HubJob } from "./model";
import { resumeJobs } from "./resume";

const episode = (id: string, overrides: Partial<HubJob> = {}): HubJob => ({
  key: `video:${id}`,
  engine: "video",
  unitId: id,
  titleId: "show-1",
  kind: "episode",
  title: "Show",
  state: "paused",
  progress: 0,
  queuedAt: 0,
  ...overrides,
});

const chapter = (id: string, overrides: Partial<HubJob> = {}) =>
  episode(id, {
    key: `chapter:${id}`,
    engine: "chapter",
    kind: "chapter",
    ...overrides,
  });

/** Which downloads end up held, and whether Pause all still is. */
const engines = (all: readonly HubJob[]) => {
  const held = new Set(all.map((job) => job.unitId));
  const state = { pausedAll: true, held };
  return {
    state,
    targets: {
      pause: async (job: HubJob) => void held.add(job.unitId),
      liftPauseAll: () => {
        state.pausedAll = false;
      },
      resumeChapter: async (id: string) => void held.delete(id),
      resumeVideo: async (id: string) => held.delete(id),
    },
  };
};

describe("resumeJobs", () => {
  it.each([
    ["episodes", episode],
    ["chapters", chapter],
  ])("resumes every one of a row's %s under Pause all", async (_, job) => {
    const row = [job("1"), job("2"), job("3")];
    const all = [...row, episode("movie", { kind: "movie" })];
    const { state, targets } = engines(all);

    await resumeJobs(row, { pausedAll: true, all }, targets);

    expect(state.pausedAll).toBe(false);
    expect([...state.held]).toEqual(["movie"]);
  });

  it("leaves a failed download alone when it lifts Pause all", async () => {
    const row = [episode("1")];
    const failed = episode("broken", { state: "failed" });
    const { targets } = engines(row);
    const pause = jest.spyOn(targets, "pause");

    await resumeJobs(row, { pausedAll: true, all: [...row, failed] }, targets);

    expect(pause).not.toHaveBeenCalled();
  });

  it("pauses nothing else when Pause all is off", async () => {
    const all = [episode("1"), episode("2")];
    const { state, targets } = engines(all);
    const lift = jest.spyOn(targets, "liftPauseAll");

    await resumeJobs([all[0]], { pausedAll: false, all }, targets);

    expect(lift).not.toHaveBeenCalled();
    expect([...state.held]).toEqual(["2"]);
  });
});
