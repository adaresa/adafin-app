import type { TFunction } from "i18next";
import type { HubJob, QueueRow, StoredTitle } from "./model";
import {
  downloadingCaption,
  jobLabel,
  queueRowText,
  rateText,
  storageText,
  titleCard,
} from "./presentation";

// The key and its values, so the test reads what each line is made of.
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

const job = (overrides: Partial<HubJob>): HubJob => ({
  key: "chapter:C53",
  engine: "chapter",
  unitId: "C53",
  titleId: "TIDE",
  kind: "chapter",
  title: "Tidebound",
  state: "queued",
  progress: 0,
  queuedAt: 0,
  chapterNumber: "53",
  ...overrides,
});

const row = (...jobs: HubJob[]): QueueRow => ({ key: jobs[0].key, jobs });

describe("queue rows", () => {
  test("a downloading chapter counts pages; a tap pauses it", () => {
    const text = queueRowText(
      t,
      row(
        job({
          state: "downloading",
          progress: 0.2,
          pages: { done: 12, total: 61 },
        }),
      ),
    );
    expect(text).toMatchObject({
      detail: 'adafin.media.chapter {"number":"53"}',
      meta: 'adafin.downloads.page_progress {"done":12,"total":61}',
      status: "downloading",
      progress: 0.2,
      hint: "adafin.hub.hint_pause",
    });
  });

  test("queued chapters of one series read as a range and a count", () => {
    const text = queueRowText(
      t,
      row(
        job({ chapterNumber: "54" }),
        job({ chapterNumber: "55" }),
        job({ chapterNumber: "56" }),
      ),
    );
    expect(text.detail).toBe(
      'adafin.media.chapters_range {"first":"54","last":"56"}',
    );
    expect(text.meta).toBe('adafin.hub.queued_count {"count":3}');
    expect(text.status).toBe("queued");
  });

  test("an episode reads S · E and its name, its bytes as done of total", () => {
    const text = queueRowText(
      t,
      row(
        job({
          engine: "video",
          kind: "episode",
          state: "downloading",
          bytes: { done: 1.3 * 1024 ** 3, total: 2.1 * 1024 ** 3 },
          item: { Name: "The Undertow", ParentIndexNumber: 2, IndexNumber: 4 },
        }),
      ),
    );
    expect(text.detail).toBe(
      'adafin.media.episode_position {"season":2,"episode":4} · The Undertow',
    );
    expect(text.meta).toBe(
      'adafin.hub.bytes_progress {"done":"1.3 GB","total":"2.1 GB"}',
    );
  });

  test("waiting for Wi-Fi is amber, a failure red with its reason, a pause resumes", () => {
    expect(
      queueRowText(t, row(job({ state: "waitingForWifi" }))),
    ).toMatchObject({
      meta: "adafin.downloads.blocker.wifi_only",
      metaTone: "waiting",
      status: "waitingForWifi",
    });
    expect(
      queueRowText(t, row(job({ state: "failed", failure: "no_space" }))),
    ).toMatchObject({
      meta: "adafin.downloads.failure.no_space",
      metaTone: "danger",
      hint: "adafin.hub.hint_retry",
    });
    expect(
      queueRowText(
        t,
        row(job({ engine: "video", kind: "movie", state: "failed" })),
      ).meta,
    ).toBe("adafin.downloads.status.failed");
    expect(
      queueRowText(
        t,
        row(
          job({
            engine: "video",
            kind: "movie",
            state: "failed",
            videoFailure: "conversion",
          }),
        ),
      ).meta,
    ).toBe("adafin.hub.video_failure.conversion");
    expect(
      queueRowText(
        t,
        row(job({ engine: "video", state: "failed", videoFailure: "other" })),
      ).meta,
    ).toBe("adafin.downloads.status.failed");
    expect(queueRowText(t, row(job({ state: "paused" })))).toMatchObject({
      meta: "adafin.hub.paused",
      status: "paused",
      hint: "adafin.hub.hint_resume",
    });
  });

  // Seen on the emulator: chapters 1, 3–6 read as "Chapters 1–6".
  test("a row with a gap lists its chapters rather than a range", () => {
    const text = queueRowText(
      t,
      row(
        job({ chapterNumber: "1" }),
        job({ chapterNumber: "3" }),
        job({ chapterNumber: "4" }),
      ),
    );
    expect(text.detail).toBe(
      'adafin.media.chapters_list {"numbers":"1, 3, 4"}',
    );
  });

  test("a queued chapter waiting on the network says so", () => {
    expect(queueRowText(t, row(job({ wait: "offline" }))).meta).toBe(
      "adafin.downloads.blocker.offline",
    );
  });
});

describe("a series' queued episodes in one row", () => {
  const episode = (n: number, season = 2): HubJob =>
    job({
      key: `video:E${n}`,
      engine: "video",
      unitId: `E${n}`,
      kind: "episode",
      title: "Night Shift",
      chapterNumber: undefined,
      item: {
        Id: `E${n}`,
        Name: `Part ${n}`,
        ParentIndexNumber: season,
        IndexNumber: n,
      },
    });

  test("a season's run reads as a range, with the count", () => {
    const text = queueRowText(t, row(episode(7), episode(8), episode(9)));
    expect(text.detail).toBe(
      'adafin.media.episodes_range {"season":2,"first":7,"last":9}',
    );
    expect(text.meta).toBe('adafin.hub.queued_count {"count":3}');
  });

  test("a gap or another season reads as a count", () => {
    expect(queueRowText(t, row(episode(7), episode(9))).detail).toBe(
      'adafin.media.episodes_count {"count":2}',
    );
    expect(queueRowText(t, row(episode(10), episode(1, 3))).detail).toBe(
      'adafin.media.episodes_count {"count":2}',
    );
  });

  test("each one in the list is named on its own", () => {
    expect(jobLabel(t, episode(7))).toBe(
      'adafin.media.episode_position {"season":2,"episode":7} · Part 7',
    );
  });
  const GB = 1024 ** 3;
  const running = (n: number, done: number): HubJob => ({
    ...episode(n),
    state: "downloading",
    progress: done / (2 * GB),
    bytes: { done, total: 2 * GB },
  });

  test("running episodes share a row: their count, bytes and progress together", () => {
    const text = queueRowText(t, row(running(1, GB), running(2, GB / 2)));
    expect(text.detail).toBe(
      'adafin.media.episodes_range {"season":2,"first":1,"last":2}',
    );
    expect(text.meta).toBe(
      'adafin.hub.downloading_count {"count":2} · adafin.hub.bytes_progress {"done":"1.5 GB","total":"4.0 GB"}',
    );
    expect(text.progress).toBeCloseTo(0.375);
    // Its list gives each one's percent.
    expect(jobLabel(t, running(1, GB))).toBe(
      'adafin.media.episode_position {"season":2,"episode":1} · Part 1 · 50%',
    );
  });

  test("the Downloading header sums the running downloads' bytes with the speed", () => {
    const jobs = [running(1, GB), running(2, GB / 2), episode(3)];
    expect(downloadingCaption(t, jobs, 3 * 1024 ** 2)).toBe(
      'adafin.hub.bytes_progress {"done":"1.5 GB","total":"4.0 GB"} · adafin.hub.speed {"size":"3.0 MB"}',
    );
    // One download: the speed alone, as its row has the bytes.
    expect(downloadingCaption(t, [running(1, GB)], 1024)).toBe(
      'adafin.hub.speed {"size":"1 KB"}',
    );
    expect(downloadingCaption(t, [episode(3)], undefined)).toBeUndefined();
  });
});

describe("ready offline cards", () => {
  const title = (overrides: Partial<StoredTitle>): StoredTitle => ({
    key: "manhwa:TIDE",
    engine: "chapter",
    kind: "manhwa",
    titleId: "TIDE",
    title: "Tidebound",
    units: 23,
    unitIds: [],
    finishedIds: [],
    bytes: 412 * 1024 ** 2,
    newCount: 2,
    finished: false,
    ...overrides,
  });

  test("carry the size line and the N new badge", () => {
    const card = titleCard(t, title({}), { poster: { uri: "file:///cover" } });
    expect(card.subtitle).toBe(
      'adafin.hub.chapters_size {"count":23,"size":"412 MB"}',
    );
    expect(card.badges).toMatchObject({ newCount: 2, downloaded: false });
    expect(card.poster).toMatchObject({ uri: "file:///cover", aspect: 2 / 3 });
    expect(card.mediaKind).toBe("manhwa");
  });

  test("a movie reads Movie and its size", () => {
    const card = titleCard(
      t,
      title({ engine: "video", kind: "movie", units: 1, newCount: 0 }),
      {},
    );
    expect(card.subtitle).toBe('adafin.hub.movie_size {"size":"412 MB"}');
    expect(card.badges.newCount).toBe(0);
  });
});

describe("a downloaded album's card", () => {
  const album: StoredTitle = {
    key: "music:LIGHTS",
    engine: "song",
    kind: "music",
    titleId: "LIGHTS",
    title: "Northern Lights",
    artist: "Halden Wave",
    units: 9,
    unitIds: [],
    finishedIds: [],
    bytes: 98 * 1024 ** 2,
    newCount: 0,
    finished: false,
  };

  test("says how many songs it has, and that more are coming", () => {
    const card = titleCard(t, album, {});
    expect(card.subtitle).toBe(
      'adafin.hub.songs_size {"count":9,"size":"98 MB"}',
    );
    expect(card.accessibilityLabel).toContain("Halden Wave");
    expect(titleCard(t, { ...album, downloading: true }, {}).subtitle).toBe(
      "adafin.downloads.status.downloading",
    );
  });
});

describe("the storage summary", () => {
  const storage = {
    videoBytes: 20 * 1024 ** 3,
    chapterBytes: 0,
    musicBytes: 0,
    usedBytes: 20 * 1024 ** 3,
    freeBytes: 41 * 1024 ** 3,
    fraction: 0.3,
  };

  test("names only what takes space", () => {
    const video = 'adafin.hub.storage_video\u00a0{"size":"20.0\u00a0GB"}';
    const music = 'adafin.hub.storage_music\u00a0{"size":"98\u00a0MB"}';
    const musicBytes = 98 * 1024 ** 2;
    expect(storageText(t, storage).lines[0]).toBe(video);
    expect(storageText(t, { ...storage, musicBytes }).lines[0]).toBe(
      `${video} · ${music}`,
    );
    expect(
      storageText(t, { ...storage, videoBytes: 0, musicBytes }).lines[0],
    ).toBe(music);
  });

  test("with nothing downloaded, says only what is free", () => {
    const { lines, accessibilityLabel } = storageText(t, {
      ...storage,
      videoBytes: 0,
      usedBytes: 0,
    });
    expect(lines).toEqual(['adafin.downloads.space_free {"size":"41.0 GB"}']);
    expect(accessibilityLabel).toBe(
      'adafin.hub.storage_spoken_empty {"used":"0 KB","free":"41.0 GB"}',
    );
  });
});

describe("the speed line", () => {
  test("reads the speed and the time left, rounded up to a minute", () => {
    expect(rateText(t, { speed: 2.4 * 1024 ** 2, secondsLeft: 330 })).toBe(
      'adafin.hub.speed {"size":"2.4 MB"} · adafin.media.minutes_left {"minutes":6}',
    );
    expect(rateText(t, { speed: 2.4 * 1024 ** 2, secondsLeft: 10 })).toBe(
      'adafin.hub.speed {"size":"2.4 MB"} · adafin.media.minutes_left {"minutes":1}',
    );
  });

  test("is the speed alone when the total is unknown", () => {
    expect(rateText(t, { speed: 512 * 1024 })).toBe(
      'adafin.hub.speed {"size":"512 KB"}',
    );
  });
});
