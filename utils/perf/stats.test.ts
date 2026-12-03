import { coveredMs, median, requestPath, summarize } from "./stats";

describe("coveredMs", () => {
  test("counts two requests in flight together once", () => {
    expect(
      coveredMs(
        [
          { start: 0, end: 100 },
          { start: 50, end: 150 },
        ],
        0,
        1000,
      ),
    ).toBe(150);
  });

  test("adds requests that do not overlap", () => {
    expect(
      coveredMs(
        [
          { start: 300, end: 400 },
          { start: 0, end: 100 },
        ],
        0,
        1000,
      ),
    ).toBe(200);
  });

  test("counts only the part inside the window", () => {
    // A request already running before the tap, and one still running after.
    expect(
      coveredMs(
        [
          { start: -50, end: 20 },
          { start: 90, end: 500 },
        ],
        0,
        100,
      ),
    ).toBe(30);
  });

  test("a request wholly inside another adds nothing", () => {
    expect(
      coveredMs(
        [
          { start: 0, end: 300 },
          { start: 100, end: 200 },
        ],
        0,
        1000,
      ),
    ).toBe(300);
  });

  test("is zero with no requests, or none in the window", () => {
    expect(coveredMs([], 0, 100)).toBe(0);
    expect(coveredMs([{ start: 200, end: 300 }], 0, 100)).toBe(0);
  });
});

describe("median and summarize", () => {
  test("odd and even counts", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });

  test("summarize gives the median and spread, rounded", () => {
    expect(summarize([10.4, 30.6, 20.2])).toEqual({
      runs: 3,
      median: 20,
      min: 10,
      max: 31,
    });
    expect(summarize([])).toBeUndefined();
  });
});

describe("requestPath", () => {
  test("drops the origin and the query, which can carry a token", () => {
    expect(
      requestPath(
        "https://media.example/Items/abc/PlaybackInfo?api_key=s3cret",
      ),
    ).toBe("/Items/abc/PlaybackInfo");
  });

  test("keeps a relative path, and gives / for a bare origin", () => {
    expect(requestPath("/Users/me/Items?x=1")).toBe("/Users/me/Items");
    expect(requestPath("https://media.example")).toBe("/");
    expect(requestPath("https://media.example/a#frag")).toBe("/a");
  });
});
