import { PerfTrace, type TraceDeps } from "./trace";

const makeTrace = () => {
  let clock = 1000;
  let saved: string | undefined;
  const lines: string[] = [];
  const deps: TraceDeps = {
    now: () => clock,
    wallClock: () => "2026-12-02T10:00:00.000Z",
    load: () => saved,
    save: (json) => {
      saved = json;
    },
    log: (line) => lines.push(line),
  };
  return {
    trace: new PerfTrace(deps),
    deps,
    lines,
    advance: (ms: number) => {
      clock += ms;
    },
    saved: () => saved,
  };
};

describe("PerfTrace spans", () => {
  test("splits a wait into network and app time", () => {
    const { trace, advance } = makeTrace();
    trace.begin("player.firstFrame");
    advance(100);
    const done = trace.request(
      "jellyfin",
      "https://host/Items/1/PlaybackInfo?k=1",
    );
    advance(300);
    done(200);
    advance(50);
    trace.step("player.firstFrame", "present");
    advance(550);
    const result = trace.end("player.firstFrame")!;

    expect(result.totalMs).toBe(1000);
    expect(result.networkMs).toBe(300);
    expect(result.appMs).toBe(700);
    expect(result.steps).toEqual({ present: 450 });
    expect(result.requests).toEqual([
      {
        kind: "jellyfin",
        path: "/Items/1/PlaybackInfo",
        startMs: 100,
        ms: 300,
        status: 200,
      },
    ]);
  });

  test("a request still in flight at the end counts up to the end", () => {
    const { trace, advance } = makeTrace();
    trace.begin("reader.firstPage");
    advance(200);
    trace.request("page", "https://host/page/1");
    advance(100);
    const result = trace.end("reader.firstPage")!;
    expect(result.networkMs).toBe(100);
    expect(result.requests[0].ms).toBe(100);
  });

  test("requests finished before the span opened do not count", () => {
    const { trace, advance } = makeTrace();
    const done = trace.request("jellyfin", "https://host/old");
    advance(100);
    done(200);
    trace.begin("reader.firstPage");
    advance(100);
    const result = trace.end("reader.firstPage")!;
    expect(result.networkMs).toBe(0);
    expect(result.requestCount).toBe(0);
  });

  test("a request whose end never came stops counting", () => {
    // Seen on Android: a cancelled library fetch stayed open for minutes and
    // made a whole player span "network".
    const { trace, advance } = makeTrace();
    trace.request("manhwa", "https://host/manhwa-auth/v1/library");
    advance(60_000);
    trace.begin("player.firstFrame");
    advance(500);
    const result = trace.end("player.firstFrame")!;
    expect(result.networkMs).toBe(0);
    expect(result.requestCount).toBe(0);
  });

  test("time before the span (the native launch) is app time", () => {
    const { trace, advance } = makeTrace();
    trace.begin("startup", {}, trace.startedAt, 400);
    const done = trace.request("jellyfin", "https://host/Users/Me");
    advance(250);
    done(200);
    advance(350);
    const result = trace.end("startup")!;
    expect(result.preMs).toBe(400);
    expect(result.totalMs).toBe(1000);
    expect(result.networkMs).toBe(250);
    expect(result.appMs).toBe(750);
  });

  test("an end given after the fact cuts the span there", () => {
    const { trace, advance } = makeTrace();
    trace.begin("player.firstFrame");
    advance(2000);
    const result = trace.end("player.firstFrame", {}, trace.now() - 800)!;
    expect(result.totalMs).toBe(1200);
  });

  test("a second begin replaces a span that never ended", () => {
    const { trace, advance } = makeTrace();
    trace.begin("reader.firstPage");
    advance(5000);
    trace.begin("reader.firstPage");
    advance(300);
    expect(trace.end("reader.firstPage")!.totalMs).toBe(300);
  });

  test("ending a span that is not open records nothing", () => {
    const { trace, lines } = makeTrace();
    expect(trace.end("reader.firstPage")).toBeUndefined();
    expect(trace.results().spans).toHaveLength(0);
    expect(lines).toHaveLength(0);
  });

  test("only the first time a step is reached counts", () => {
    const { trace, advance } = makeTrace();
    trace.begin("player.firstFrame");
    advance(10);
    trace.step("player.firstFrame", "load");
    advance(10);
    trace.step("player.firstFrame", "load");
    expect(trace.end("player.firstFrame")!.steps).toEqual({ load: 10 });
  });
});

describe("PerfTrace results", () => {
  test("survive a new launch, for repeated cold starts", () => {
    const first = makeTrace();
    first.trace.begin("reader.firstPage");
    first.advance(100);
    first.trace.end("reader.firstPage");

    const second = new PerfTrace({ ...first.deps });
    second.begin("reader.firstPage");
    first.advance(300);
    second.end("reader.firstPage");

    expect(second.results().spans.map((span) => span.totalMs)).toEqual([
      100, 300,
    ]);
    expect(second.summary().spans["reader.firstPage"].total).toEqual({
      runs: 2,
      median: 200,
      min: 100,
      max: 300,
    });
  });

  test("each result is one console line tagged for logcat", () => {
    const { trace, lines } = makeTrace();
    trace.memory("home-shown", 150 * 1024 * 1024);
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith("AdafinPerf {")).toBe(true);
    expect(JSON.parse(lines[0].slice("AdafinPerf ".length))).toMatchObject({
      kind: "memory",
      label: "home-shown",
      mb: 150,
    });
  });

  test("an unknown memory reading is not recorded", () => {
    const { trace } = makeTrace();
    trace.memory("home-shown", 0);
    expect(trace.results().memory).toHaveLength(0);
  });

  test("broken stored results start afresh instead of throwing", () => {
    const { deps } = makeTrace();
    const trace = new PerfTrace({ ...deps, load: () => "{not json" });
    expect(trace.results()).toEqual({ spans: [], memory: [], frames: [] });
  });

  test("clear forgets everything", () => {
    const { trace, saved } = makeTrace();
    trace.memory("a", 1024 * 1024);
    trace.clear();
    expect(trace.results().memory).toHaveLength(0);
    expect(JSON.parse(saved()!)).toEqual({
      spans: [],
      memory: [],
      frames: [],
    });
  });
});
