import { type Chapter, chapterStatus, filterChapters } from "./chapters";
import { continueReading, filterByTitle, parseLibrary } from "./library";

const LIBRARY_URL = "https://media.example.com/manhwa-auth/v1/library";

const entry = (overrides: Record<string, unknown> = {}) => ({
  id: "0A1B2C3D4E5F6",
  title: "Solo Title",
  cover: "/manhwa-auth/v1/cover?series=0A1B2C3D4E5F6",
  author: "Someone",
  status: "ONGOING",
  genres: ["Action"],
  description: "A story.",
  chapters: 52,
  read: 30,
  new: ["53", "54"],
  lastReadAt: "2026-11-29T21:03:00Z",
  resume: { bookId: "BOOK1", number: "31", page: 40, pages: 130 },
  progressUnavailable: false,
  ...overrides,
});

describe("parseLibrary", () => {
  test("reads the bridge's series and resolves covers on the same origin", () => {
    const [series] = parseLibrary({ series: [entry()] }, LIBRARY_URL);
    expect(series).toEqual({
      id: "0A1B2C3D4E5F6",
      title: "Solo Title",
      coverUrl:
        "https://media.example.com/manhwa-auth/v1/cover?series=0A1B2C3D4E5F6",
      author: "Someone",
      status: "ONGOING",
      genres: ["Action"],
      description: "A story.",
      chapters: 52,
      read: 30,
      newChapters: ["53", "54"],
      lastReadAt: "2026-11-29T21:03:00Z",
      resume: { bookId: "BOOK1", number: "31", page: 40, pages: 130 },
      progressUnavailable: false,
    });
  });

  test("skips entries without an id or title and survives odd fields", () => {
    const series = parseLibrary(
      {
        series: [
          entry({ id: "" }),
          entry({ title: 7 }),
          null,
          entry({
            genres: "Action",
            new: undefined,
            resume: null,
            lastReadAt: undefined,
            chapters: "52",
            progressUnavailable: true,
          }),
        ],
      },
      LIBRARY_URL,
    );
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({
      genres: [],
      newChapters: [],
      resume: null,
      chapters: 0,
      progressUnavailable: true,
    });
    expect(series[0].lastReadAt).toBeUndefined();
  });

  test("a body that is not a library is an empty one", () => {
    expect(parseLibrary("<html>", LIBRARY_URL)).toEqual([]);
    expect(parseLibrary({ series: "x" }, LIBRARY_URL)).toEqual([]);
  });
});

describe("continueReading", () => {
  test("lists series with a resume target and a read time, newest first", () => {
    const series = parseLibrary(
      {
        series: [
          entry({ id: "OLD", lastReadAt: "2026-11-01T00:00:00Z" }),
          entry({ id: "NEVER", lastReadAt: undefined }),
          entry({ id: "DONE", resume: null }),
          entry({ id: "NEW", lastReadAt: "2026-11-30T00:00:00Z" }),
        ],
      },
      LIBRARY_URL,
    );
    expect(continueReading(series).map((item) => item.id)).toEqual([
      "NEW",
      "OLD",
    ]);
  });
});

test("filterByTitle matches a case-insensitive substring", () => {
  const series = parseLibrary(
    {
      series: [
        entry({ id: "A", title: "Tower Climb" }),
        entry({ id: "B", title: "Sea" }),
      ],
    },
    LIBRARY_URL,
  );
  expect(filterByTitle(series, "  TOWER ").map((item) => item.id)).toEqual([
    "A",
  ]);
  expect(filterByTitle(series, "")).toHaveLength(2);
});

const chapter = (
  id: string,
  number: number,
  progress?: Chapter["progress"],
): Chapter => ({
  id,
  number: String(number),
  numberSort: number,
  pagesCount: 120,
  ...(progress ? { progress } : {}),
});

describe("chapters", () => {
  test("status follows the web hub: read, then new, then in progress", () => {
    const read = chapter("A", 53, { page: 120, completed: true });
    const started = chapter("B", 53, { page: 4, completed: false });
    const fresh = chapter("C", 54);
    const old = chapter("D", 2);
    expect(chapterStatus(read, ["53"])).toBe("read");
    expect(chapterStatus(started, ["53"])).toBe("new");
    expect(chapterStatus(started, [])).toBe("in_progress");
    expect(chapterStatus(fresh, ["53", "54"])).toBe("new");
    expect(chapterStatus(old, ["53"])).toBe("unread");
  });

  test("chapter search takes 'Chapter N' or just N", () => {
    const chapters = [chapter("A", 5), chapter("B", 15), chapter("C", 51)];
    expect(filterChapters(chapters, "Chapter 5").map((c) => c.id)).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(filterChapters(chapters, "51").map((c) => c.id)).toEqual(["C"]);
  });
});
