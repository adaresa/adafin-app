import i18next, { type TFunction } from "i18next";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { DownloadRecord } from "@/features/manhwa/downloads/downloadIndex";
import en from "@/translations/en.json";
import {
  chapterControl,
  manhwaMeta,
  manhwaPrimary,
  manhwaProgress,
  orderChapters,
  publicationStatus,
  releaseLine,
  seriesControl,
} from "./presentation";

let t: TFunction;
beforeAll(async () => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  t = instance.t;
});

const series = (extra: Partial<LibrarySeries> = {}): LibrarySeries => ({
  id: "tide",
  title: "Tidebound",
  author: "Seo Ha-rin",
  status: "ONGOING",
  genres: ["Fantasy", "Drama"],
  description: "",
  chapters: 53,
  read: 51,
  newChapters: [],
  resume: null,
  progressUnavailable: false,
  ...extra,
});

const chapter = (number: number, extra: Partial<Chapter> = {}): Chapter => ({
  id: `b${number}`,
  number: String(number),
  numberSort: number,
  pagesCount: 60,
  ...extra,
});

describe("manhwaMeta", () => {
  test("is author · genre · status · chapters (mockup A)", () => {
    expect(manhwaMeta(t, series())).toEqual([
      "Seo Ha-rin",
      "Fantasy",
      "Ongoing",
      "53 chapters",
    ]);
  });
  test("leaves out what the server did not say", () => {
    expect(
      manhwaMeta(
        t,
        series({ author: "", genres: [], status: "UNKNOWN", chapters: 1 }),
      ),
    ).toEqual(["1 chapter"]);
  });
  test("words a status it does not know as the server spells it", () => {
    expect(publicationStatus(t, "PAUSED")).toBe("Paused");
  });
});

describe("manhwaPrimary", () => {
  const resume = { bookId: "b52", number: "52", page: 14, pages: 63 };

  test("resumes where the series was last read, with the page", () => {
    expect(
      manhwaPrimary(
        t,
        series({ resume, lastReadAt: "2026-11-30T10:00:00Z" }),
        chapter(1),
      ),
    ).toEqual({
      label: "Resume · Chapter 52",
      target: { bookId: "b52", page: 14 },
      side: "page 14 of 63",
    });
  });
  test("starts a never-read series at the library's first unread", () => {
    expect(manhwaPrimary(t, series({ resume }), chapter(1))).toEqual({
      label: "Start reading",
      target: { bookId: "b52" },
    });
  });
  test("starts at the first chapter without a resume target", () => {
    expect(manhwaPrimary(t, series(), chapter(1))).toEqual({
      label: "Start reading",
      target: { bookId: "b1" },
    });
  });
  test("is nothing with nowhere to open", () => {
    expect(manhwaPrimary(t, series(), undefined)).toBeUndefined();
  });
});

describe("manhwaProgress", () => {
  test("counts the chapters read", () => {
    expect(manhwaProgress(t, series(), false)).toEqual({
      line: "51 of 53 chapters read",
      fraction: 51 / 53,
    });
  });
  test("offline, counts what is on the device", () => {
    expect(manhwaProgress(t, series({ chapters: 4 }), true).line).toBe(
      "4 downloaded",
    );
  });
  test("says when the reading status is unavailable", () => {
    expect(
      manhwaProgress(t, series({ progressUnavailable: true }), false),
    ).toEqual({ line: "Reading status unavailable" });
  });
});

describe("releaseLine", () => {
  test("names one new chapter, or how many and which", () => {
    expect(releaseLine(t, ["53"])).toBe("New · Chapter 53");
    expect(releaseLine(t, ["53", "54"])).toBe("2 new · Chapters 53, 54");
    expect(releaseLine(t, ["51", "52", "53", "54"])).toBe(
      "4 new · Chapters 51–54",
    );
    expect(releaseLine(t, [])).toBeUndefined();
  });
});

describe("orderChapters", () => {
  const list = [chapter(2), chapter(10), chapter(1)];
  test("lists the newest first", () => {
    expect(orderChapters(list, "newest").map((c) => c.number)).toEqual([
      "10",
      "2",
      "1",
    ]);
  });
  test("lists from chapter 1", () => {
    expect(orderChapters(list, "oldest").map((c) => c.number)).toEqual([
      "1",
      "2",
      "10",
    ]);
  });
});

describe("chapterControl", () => {
  test("draws each chapter state as the one download control", () => {
    expect(chapterControl("none", undefined, undefined).status).toBe("none");
    expect(chapterControl("queued", undefined, undefined).status).toBe(
      "queued",
    );
    expect(chapterControl("failed", undefined, undefined).status).toBe(
      "failed",
    );
    expect(chapterControl("complete", undefined, undefined).status).toBe(
      "done",
    );
  });
  test("a queued chapter on cellular waits for Wi-Fi", () => {
    expect(chapterControl("queued", "wifi_only", undefined).status).toBe(
      "waitingForWifi",
    );
  });
  test("a downloading chapter fills with its pages", () => {
    expect(
      chapterControl("downloading", undefined, { done: 15, total: 60 }),
    ).toEqual({ status: "downloading", progress: 0.25 });
  });
  test("a newer edition on the server is still a downloaded chapter", () => {
    expect(chapterControl("stale", undefined, undefined).status).toBe("done");
  });
});

describe("seriesControl", () => {
  const record = (
    bookId: string,
    extra: Partial<DownloadRecord> = {},
  ): DownloadRecord => ({
    owner: "o",
    bookId,
    seriesId: "tide",
    seriesTitle: "Tidebound",
    number: bookId,
    numberSort: 0,
    pagesCount: 60,
    ...extra,
  });
  const copy = {
    pagesCount: 60,
    sizeBytes: 1,
    downloadedAt: "2026-12-01T00:00:00Z",
  };
  const job = (state: "queued" | "downloading") => ({
    state,
    queuedAt: "2026-12-01T00:00:00Z",
  });

  test("is the plain glyph with nothing downloading and some left", () => {
    expect(
      seriesControl([record("a", { copy })], "tide", 3, undefined),
    ).toEqual({ status: "none", progress: 0 });
  });
  test("fills with the share of the run already on the device", () => {
    expect(
      seriesControl(
        [
          record("a", { copy }),
          record("b", { job: job("downloading") }),
          record("c", { job: job("queued") }),
          // Another series counts for nothing.
          record("x", { seriesId: "other", job: job("queued") }),
        ],
        "tide",
        5,
        undefined,
      ),
    ).toEqual({ status: "downloading", progress: 1 / 3 });
  });
  test("waits, for Wi-Fi when that is why", () => {
    const records = [record("b", { job: job("queued") })];
    expect(seriesControl(records, "tide", 5, undefined).status).toBe("queued");
    expect(seriesControl(records, "tide", 5, "wifi_only").status).toBe(
      "waitingForWifi",
    );
  });
  test("is done once every chapter is on the device", () => {
    expect(
      seriesControl(
        [record("a", { copy }), record("b", { copy })],
        "tide",
        2,
        undefined,
      ).status,
    ).toBe("done");
  });
});
