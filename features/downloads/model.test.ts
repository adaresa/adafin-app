import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { DownloadRecord } from "@/features/manhwa/downloads/downloadIndex";
import type { DownloadedItem, JobStatus } from "@/providers/Downloads/types";
import {
  chapterJob,
  chapterTitles,
  type HubJob,
  pendingJobs,
  queueRows,
  songsOfTitle,
  songTitles,
  splitUnsynced,
  storageUse,
  storedTitles,
  sumBytes,
  type VideoRule,
  videoJob,
  videoJobs,
  videoTitles,
} from "./model";

const OPEN: VideoRule = { pausedAll: false, wifiHold: false };
const WIFI: VideoRule = { pausedAll: false, wifiHold: true };
const PAUSED: VideoRule = { pausedAll: true, wifiHold: false };

const episode = (id: string, overrides: Partial<BaseItemDto> = {}) =>
  ({
    Id: id,
    Type: "Episode",
    Name: `Episode ${id}`,
    SeriesId: "SHOW",
    SeriesName: "Saltwater Kings",
    ParentIndexNumber: 2,
    IndexNumber: 4,
    ...overrides,
  }) as BaseItemDto;

const movie = (id: string, overrides: Partial<BaseItemDto> = {}) =>
  ({ Id: id, Type: "Movie", Name: "Low Tide", ...overrides }) as BaseItemDto;

const job = (
  item: BaseItemDto,
  status: JobStatus["status"],
  overrides: Partial<JobStatus> = {},
): JobStatus =>
  ({
    id: item.Id,
    itemId: item.Id,
    item,
    inputUrl: `https://jf.example.com/Videos/${item.Id}/stream`,
    deviceId: "device",
    progress: 0,
    status,
    timestamp: new Date("2026-12-02T10:00:00Z"),
    mediaSource: {},
    maxBitrate: { key: "Max", value: undefined },
    ...overrides,
  }) as JobStatus;

const record = (
  bookId: string,
  overrides: Partial<DownloadRecord> = {},
): DownloadRecord => ({
  owner: "server|user",
  bookId,
  seriesId: "TIDEBOUND",
  seriesTitle: "Tidebound",
  number: bookId.replace(/\D/g, ""),
  numberSort: Number(bookId.replace(/\D/g, "")),
  pagesCount: 61,
  ...overrides,
});

const queued = (at: string) => ({ state: "queued" as const, queuedAt: at });

describe("video jobs", () => {
  test("upstream's states map onto the hub's", () => {
    const item = episode("E1");
    expect(videoJob(job(item, "downloading"), OPEN).state).toBe("downloading");
    expect(videoJob(job(item, "queued"), OPEN).state).toBe("queued");
    expect(videoJob(job(item, "pending"), OPEN).state).toBe("queued");
    expect(videoJob(job(item, "error"), OPEN).state).toBe("failed");
    expect(
      videoJob({ ...job(item, "error"), failure: "refused" }, OPEN)
        .videoFailure,
    ).toBe("refused");
    expect(videoJob(job(item, "completed"), OPEN)).toMatchObject({
      state: "done",
      progress: 1,
    });
  });

  // After a relaunch the engine restores a re-enqueued job as queued and
  // misses its started event.
  test("a queued job that receives bytes is downloading", () => {
    expect(
      videoJob(job(episode("E1"), "queued", { bytesDownloaded: 1 }), OPEN)
        .state,
    ).toBe("downloading");
    expect(
      videoJob(job(episode("E1"), "queued", { bytesDownloaded: 0 }), OPEN)
        .state,
    ).toBe("queued");
  });

  test("progress and bytes come from upstream's percent and byte counts", () => {
    const mapped = videoJob(
      job(episode("E1"), "downloading", {
        progress: 64,
        bytesDownloaded: 1_300,
        estimatedTotalSizeBytes: 2_100,
      }),
      OPEN,
    );
    expect(mapped.progress).toBeCloseTo(0.64);
    expect(mapped.bytes).toEqual({ done: 1_300, total: 2_100 });
    expect(mapped).toMatchObject({
      key: "video:E1",
      engine: "video",
      kind: "episode",
      title: "Saltwater Kings",
      titleId: "SHOW",
    });
  });

  // iOS holds a task on cellular natively: the engine still says
  // "downloading", but nothing moves until Wi-Fi.
  test("a running or queued job under the Wi-Fi rule is waiting for Wi-Fi", () => {
    expect(videoJob(job(movie("M1"), "downloading"), WIFI).state).toBe(
      "waitingForWifi",
    );
    expect(videoJob(job(movie("M1"), "queued"), WIFI).state).toBe(
      "waitingForWifi",
    );
    // A failure stays a failure whatever the network.
    expect(videoJob(job(movie("M1"), "error"), WIFI).state).toBe("failed");
  });

  test("under Pause all a job still in memory shows as paused", () => {
    expect(videoJob(job(movie("M1"), "downloading"), PAUSED).state).toBe(
      "paused",
    );
  });

  test("a parked job is paused, or waiting for Wi-Fi when the rule parked it", () => {
    const parked = (reason: "user" | "all" | "wifi") => ({
      itemId: "M1",
      reason,
      parkedAt: "2026-12-02T10:00:00Z",
      item: movie("M1"),
    });
    expect(videoJobs([], [parked("user")], [], OPEN)[0].state).toBe("paused");
    expect(videoJobs([], [parked("all")], [], PAUSED)[0].state).toBe("paused");
    expect(videoJobs([], [parked("wifi")], [], WIFI)[0].state).toBe(
      "waitingForWifi",
    );
    // Paused since it was parked: the pause is what the user must undo.
    expect(videoJobs([], [parked("wifi")], [], PAUSED)[0].state).toBe("paused");
  });

  test("one job per item: a live job wins over a parked or failed copy", () => {
    const item = movie("M1");
    const jobs = videoJobs(
      [job(item, "downloading")],
      [{ itemId: "M1", reason: "user", parkedAt: "x", item }],
      [{ itemId: "M1", failedAt: "x", item }],
      OPEN,
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].state).toBe("downloading");

    const failedOnly = videoJobs(
      [],
      [],
      [{ itemId: "M1", failedAt: "x", item }],
      OPEN,
    );
    expect(failedOnly[0].state).toBe("failed");
  });
});

describe("video failures from the network going away", () => {
  const item = { Id: "M1", Type: "Movie", Name: "Low Tide" } as BaseItemDto;
  // Leaving Wi-Fi can break the socket before NetInfo says so (seen on the
  // emulator): that failure is the network, not the download.
  test("wait for Wi-Fi or the network instead of showing as failed", () => {
    const failed = { itemId: "M1", failedAt: "x", item };
    expect(
      videoJobs([], [], [{ ...failed, waitsFor: "wifi" }], OPEN)[0].state,
    ).toBe("waitingForWifi");
    expect(
      videoJobs([], [], [{ ...failed, waitsFor: "network" }], OPEN)[0],
    ).toMatchObject({ state: "queued", wait: "offline" });
    expect(videoJobs([], [], [failed], OPEN)[0].state).toBe("failed");
    expect(
      videoJobs([], [], [{ ...failed, failure: "connection" }], OPEN)[0]
        .videoFailure,
    ).toBe("connection");
  });

  test("upstream's lingering failed card does not hide the wait", () => {
    const jobs = videoJobs(
      [job(item, "error")],
      [],
      [{ itemId: "M1", failedAt: "x", item, waitsFor: "wifi" }],
      OPEN,
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].state).toBe("waitingForWifi");
  });
});

describe("chapter jobs", () => {
  test("a chapter only on disk is no job", () => {
    expect(
      chapterJob(
        record("C1", {
          copy: { pagesCount: 61, sizeBytes: 10, downloadedAt: "x" },
        }),
        undefined,
        undefined,
      ),
    ).toBeUndefined();
  });

  test("the engine's job states map onto the hub's, with the reason of a failure", () => {
    expect(
      chapterJob(
        record("C53", { job: { state: "downloading", queuedAt: "x" } }),
        undefined,
        { done: 12, total: 61 },
      ),
    ).toMatchObject({
      state: "downloading",
      pages: { done: 12, total: 61 },
      chapterNumber: "53",
      key: "chapter:C53",
    });
    expect(
      chapterJob(
        record("C1", {
          job: { state: "failed", reason: "no_space", queuedAt: "x" },
        }),
        undefined,
        undefined,
      ),
    ).toMatchObject({ state: "failed", failure: "no_space" });
    expect(
      chapterJob(
        record("C1", { job: { state: "paused", queuedAt: "x" } }),
        undefined,
        undefined,
      )?.state,
    ).toBe("paused");
  });

  test("a queued chapter takes the engine's blocker", () => {
    const waiting = record("C1", { job: queued("2026-12-02T10:00:00Z") });
    expect(chapterJob(waiting, "wifi_only", undefined)?.state).toBe(
      "waitingForWifi",
    );
    expect(chapterJob(waiting, "paused", undefined)?.state).toBe("paused");
    expect(chapterJob(waiting, "offline", undefined)).toMatchObject({
      state: "queued",
      wait: "offline",
    });
    expect(chapterJob(waiting, "no_session", undefined)?.wait).toBe("session");
    expect(chapterJob(waiting, undefined, undefined)).toMatchObject({
      state: "queued",
    });
    expect(chapterJob(waiting, undefined, undefined)?.wait).toBeUndefined();
  });
});

describe("the queue", () => {
  const chapter = (
    id: string,
    at: string,
    state: HubJob["state"] = "queued",
  ) => ({
    ...(chapterJob(
      record(id, { job: queued(at) }),
      undefined,
      undefined,
    ) as HubJob),
    state,
  });

  test("runs downloading first, failed last, the rest oldest first", () => {
    const video = videoJob(
      job(movie("M1"), "queued", {
        timestamp: new Date("2026-12-02T09:00:00Z"),
      }),
      OPEN,
    );
    const rows = queueRows([
      chapter("C9", "2026-12-02T08:00:00Z", "failed"),
      chapter("C54", "2026-12-02T10:00:00Z"),
      video,
      chapter("C53", "2026-12-02T11:00:00Z", "downloading"),
    ]);
    expect(rows.map((row) => row.jobs.map((j) => j.unitId))).toEqual([
      ["C53"],
      ["M1"],
      ["C54"],
      ["C9"],
    ]);
  });

  test("chapters of one series waiting the same way share a row (mockup B: Chapters 54–57)", () => {
    const rows = queueRows([
      chapter("C53", "2026-12-02T10:00:00Z", "downloading"),
      chapter("C54", "2026-12-02T10:00:01Z"),
      chapter("C55", "2026-12-02T10:00:02Z"),
      chapter("C56", "2026-12-02T10:00:03Z"),
      chapter("C57", "2026-12-02T10:00:04Z"),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[1].jobs.map((j) => j.chapterNumber)).toEqual([
      "54",
      "55",
      "56",
      "57",
    ]);
  });

  test("a different state, series or a video in between starts a new row", () => {
    const other = {
      ...chapter("C3", "2026-12-02T10:00:02Z"),
      titleId: "OTHER",
    };
    const rows = queueRows([
      chapter("C1", "2026-12-02T10:00:00Z"),
      chapter("C2", "2026-12-02T10:00:01Z", "paused"),
      other,
    ]);
    expect(rows).toHaveLength(3);
  });

  test("a series' queued episodes share a row behind the one downloading", () => {
    const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 9, 0, n));
    const jobs = videoJobs(
      [6, 7, 8, 9].map((n) =>
        job(
          episode(`E${n}`, { IndexNumber: n }),
          n === 6 ? "downloading" : "queued",
          {
            timestamp: at(n),
            bytesDownloaded: n === 6 ? 500 : undefined,
          },
        ),
      ),
      [],
      [],
      OPEN,
    );
    const rows = queueRows(jobs);
    expect(rows.map((r) => r.jobs.map((j) => j.unitId))).toEqual([
      ["E6"],
      ["E7", "E8", "E9"],
    ]);
  });

  // iOS hands downloads to its session as they are queued and runs several at
  // once; each has a task and says "downloading" before it receives bytes.
  test("iOS downloads receiving bytes show as downloading together; the rest wait", () => {
    const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 9, 0, n));
    const started = (bytes: Record<number, number>) =>
      [6, 7, 8, 9].map((n) =>
        job(episode(`E${n}`, { IndexNumber: n }), "downloading", {
          timestamp: at(n),
          bytesDownloaded: bytes[n],
        }),
      );
    const states = (processes: JobStatus[]) =>
      videoJobs(processes, [], [], OPEN).map((j) => `${j.unitId}:${j.state}`);
    expect(states(started({ 6: 100, 8: 900 }))).toEqual([
      "E6:downloading",
      "E7:queued",
      "E8:downloading",
      "E9:queued",
    ]);
    // Before any bytes arrive, all of them are starting.
    expect(states(started({}))).toEqual([
      "E6:downloading",
      "E7:downloading",
      "E8:downloading",
      "E9:downloading",
    ]);
  });

  test("a series' running episodes share one row, its queued ones another", () => {
    const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 9, 0, n));
    const jobs = videoJobs(
      [1, 2, 3, 4, 5].map((n) =>
        job(episode(`E${n}`, { IndexNumber: n }), "downloading", {
          timestamp: at(n),
          bytesDownloaded: n <= 3 ? n * 100 : undefined,
        }),
      ),
      [],
      [],
      OPEN,
    );
    const rows = queueRows(jobs);
    expect(
      rows.map((r) => r.jobs.map((j) => `${j.unitId}:${j.state}`)),
    ).toEqual([
      ["E1:downloading", "E2:downloading", "E3:downloading"],
      ["E4:queued", "E5:queued"],
    ]);
    expect(sumBytes(rows[0].jobs)).toEqual({ done: 600 });
  });

  test("done jobs are not pending", () => {
    const done = videoJob(job(movie("M1"), "completed"), OPEN);
    expect(pendingJobs([done])).toEqual([]);
  });
});

describe("ready offline", () => {
  const downloaded = (
    item: BaseItemDto,
    size: number,
    trickplay = 0,
  ): DownloadedItem =>
    ({
      item,
      mediaSource: {},
      videoFilePath: `file:///${item.Id}.mp4`,
      videoFileSize: size,
      trickPlayData: trickplay ? { path: "t", size: trickplay } : undefined,
      userData: {
        audioStreamIndex: 0,
        subtitleStreamIndex: -1,
        isTranscoded: false,
      },
    }) as DownloadedItem;

  test("episodes group into their show, a movie is its own title", () => {
    const titles = videoTitles([
      downloaded(
        episode("E1", { UserData: { Played: true } as never }),
        1000,
        10,
      ),
      downloaded(episode("E2"), 2000),
      downloaded(
        episode("E3", { UserData: { PlaybackPositionTicks: 5 } as never }),
        3000,
      ),
      downloaded(movie("M1", { UserData: { Played: true } as never }), 4000),
    ]);
    const show = titles.find((title) => title.kind === "show");
    expect(show).toMatchObject({
      key: "video:SHOW",
      titleId: "SHOW",
      title: "Saltwater Kings",
      units: 3,
      bytes: 6010,
      // E2 is not started; E1 is watched and E3 is under way.
      newCount: 1,
      finished: false,
      unitIds: ["E1", "E2", "E3"],
      // Removable on its own while the show is not finished.
      finishedIds: ["E1"],
    });
    expect(titles.find((title) => title.kind === "movie")).toMatchObject({
      titleId: "M1",
      units: 1,
      finished: true,
      newCount: 0,
    });
  });

  test("chapters group into their series, counting the unstarted as new", () => {
    const copy = (size: number) => ({
      pagesCount: 61,
      sizeBytes: size,
      downloadedAt: "x",
    });
    const titles = chapterTitles(
      [
        record("C1", { copy: copy(100) }),
        record("C2", { copy: copy(200) }),
        record("C3", { copy: copy(300) }),
        // Queued only: not on the device yet.
        record("C4", { job: queued("x") }),
      ],
      (r) => r.bookId === "C1",
      (r) => r.bookId === "C2",
    );
    expect(titles).toEqual([
      expect.objectContaining({
        key: "manhwa:TIDEBOUND",
        units: 3,
        bytes: 600,
        newCount: 1,
        finished: false,
        finishedIds: ["C1"],
      }),
    ]);
  });

  test("a watched video whose progress is not sent yet is kept", () => {
    expect(splitUnsynced(["E1", "E2"], { E2: "stamp", E9: "stamp" })).toEqual({
      remove: ["E1"],
      keep: ["E2"],
    });
  });

  test("both engines' titles sort together by title", () => {
    const video = videoTitles([
      downloaded(movie("M1", { Name: "Low Tide" }), 1),
    ]);
    const chapters = chapterTitles(
      [
        record("C1", {
          copy: { pagesCount: 1, sizeBytes: 1, downloadedAt: "x" },
        }),
      ],
      () => false,
      () => false,
    );
    expect(storedTitles(video, chapters).map((t) => t.title)).toEqual([
      "Low Tide",
      "Tidebound",
    ]);
  });

  const song = (id: string, item: object | undefined, downloading = false) => ({
    itemId: id,
    size: downloading ? 0 : 100,
    downloading,
    item: item && { Id: id, Name: id, ...item },
  });
  const LIGHTS = {
    AlbumId: "LIGHTS",
    Album: "Northern Lights",
    AlbumArtist: "Halden Wave",
  };

  test("songs group into their albums, and one without an album stands alone", () => {
    const titles = songTitles([
      song("S1", LIGHTS),
      song("S2", LIGHTS, true),
      song("DEMO", { Name: "Demo", Artists: ["Mira", "Tove"] }),
      // Nothing to call them, but they take space and can be removed.
      song("OLD", undefined),
      song("GONE", undefined),
    ]);
    expect(titles).toEqual([
      expect.objectContaining({
        key: "music:LIGHTS",
        engine: "song",
        title: "Northern Lights",
        artist: "Halden Wave",
        units: 1,
        unitIds: ["S1", "S2"],
        bytes: 100,
        downloading: true,
      }),
      expect.objectContaining({
        key: "music:DEMO",
        title: "Demo",
        artist: "Mira, Tove",
        units: 1,
        downloading: false,
      }),
      expect.objectContaining({
        title: "",
        item: undefined,
        unitIds: ["OLD", "GONE"],
        bytes: 200,
      }),
    ]);
  });

  test("an album's songs come in its order, disc by disc", () => {
    const at = (disc: number | undefined, number: number) => ({
      ...LIGHTS,
      ParentIndexNumber: disc,
      IndexNumber: number,
    });
    const songs = [
      song("D2-1", at(2, 1)),
      song("D1-10", at(1, 10)),
      song("D1-2", at(undefined, 2)),
      song("OTHER", { AlbumId: "OTHER" }),
    ];
    expect(songsOfTitle(songs, "LIGHTS").map((item) => item.Id)).toEqual([
      "D1-2",
      "D1-10",
      "D2-1",
    ]);
  });

  test("storage splits video, chapters and music and takes the device's share", () => {
    const use = storageUse(
      [
        { engine: "video", bytes: 600 } as never,
        { engine: "chapter", bytes: 300 } as never,
        { engine: "song", bytes: 100 } as never,
      ],
      { freeBytes: 4_000, totalBytes: 10_000 },
    );
    expect(use).toEqual({
      videoBytes: 600,
      chapterBytes: 300,
      musicBytes: 100,
      usedBytes: 1_000,
      freeBytes: 4_000,
      fraction: 0.1,
    });
    expect(storageUse([], { freeBytes: 0, totalBytes: 0 }).fraction).toBe(0);
  });
});
