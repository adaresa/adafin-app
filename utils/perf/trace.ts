/**
 * A small performance trace for measuring the app on real phones: how long
 * the waits a user feels take (a cold start to Home, a tap to the first video
 * frame, a tap to the first manhwa page), and how much of each was spent
 * waiting on the network.
 *
 * A span runs from a start (the tap) to an end (the frame drawn). Requests
 * report when they start and finish; a span's network time is the stretch of
 * it during which at least one request was in flight, and the rest is app
 * time. Image fetches the native loader makes on its own (covers) are not
 * seen; the reader's page fetches are, because the reader asks for them.
 *
 * Results are kept in MMKV, so a cold start can be measured five times over,
 * and each one is also written to the console as one line tagged
 * `AdafinPerf`, which `adb logcat` reads on Android.
 *
 * Off unless the build sets EXPO_PUBLIC_PERF_TRACE=1: every entry point
 * returns at once, and the request hooks are not even installed.
 * The knowledge base documents how to read the results (how-we-work/on-device-performance).
 */
import {
  PERF_TRACE_ENABLED,
  PERF_TRACE_LOG_TAG,
  PERF_TRACE_MAX_REQUESTS,
  PERF_TRACE_MAX_RESULTS,
  PERF_TRACE_REQUESTS_PER_SPAN,
  PERF_TRACE_STALE_REQUEST_MS,
  PERF_TRACE_STORAGE_KEY,
} from "@/constants/PerfTrace";
import { coveredMs, requestPath, type Summary, summarize } from "./stats";

export type SpanName = "startup" | "player.firstFrame" | "reader.firstPage";
export type RequestKind = "jellyfin" | "manhwa" | "page";
type Meta = Record<string, string | number | boolean | undefined>;

export interface SpanRequest {
  kind: RequestKind;
  path: string;
  /** From the span's start. */
  startMs: number;
  ms: number;
  status?: string | number;
}

export interface SpanResult {
  name: SpanName;
  /** Wall-clock time the span ended. */
  at: string;
  /**
   * Time that belongs to the wait but passed before the span could start:
   * for a cold start, the native launch before JavaScript ran.
   */
  preMs: number;
  /** preMs plus the span itself. */
  totalMs: number;
  networkMs: number;
  appMs: number;
  /** Named points inside the span, in ms from its start. */
  steps: Record<string, number>;
  requestCount: number;
  /** The longest requests overlapping the span. */
  requests: SpanRequest[];
  meta: Meta;
}

export interface MemorySample {
  label: string;
  at: string;
  /** Seconds since JavaScript started. */
  uptimeS: number;
  mb: number;
}

export interface FrameSample {
  label: string;
  at: string;
  seconds: number;
  frames: number;
  dropped: number;
  /** Dropped as a share of the frames the display should have shown. */
  droppedPct: number;
  longestFrameMs: number;
  /** Frames JavaScript itself got to run in the same window. */
  jsFrames?: number;
  jsDropped?: number;
}

export interface StoredResults {
  spans: SpanResult[];
  memory: MemorySample[];
  frames: FrameSample[];
}

interface ActiveSpan {
  start: number;
  preMs: number;
  steps: Record<string, number>;
  meta: Meta;
}

interface RequestRecord {
  kind: RequestKind;
  path: string;
  start: number;
  end?: number;
  status?: string | number;
}

export interface TraceDeps {
  /** Monotonic milliseconds (performance.now()). */
  now: () => number;
  /** Wall-clock time, as an ISO string. */
  wallClock: () => string;
  load: () => string | undefined;
  save: (json: string) => void;
  log: (line: string) => void;
}

const EMPTY: StoredResults = { spans: [], memory: [], frames: [] };

const keepLast = <T>(list: T[], max: number): T[] =>
  list.length > max ? list.slice(list.length - max) : list;

const round1 = (value: number) => Math.round(value * 10) / 10;

export class PerfTrace {
  readonly #deps: TraceDeps;
  readonly #active = new Map<SpanName, ActiveSpan>();
  #requests: RequestRecord[] = [];
  #results: StoredResults | undefined;
  readonly #startedAt: number;

  constructor(deps: TraceDeps) {
    this.#deps = deps;
    this.#startedAt = deps.now();
  }

  get #stored(): StoredResults {
    if (!this.#results) {
      try {
        const json = this.#deps.load();
        const parsed = json ? (JSON.parse(json) as Partial<StoredResults>) : {};
        this.#results = {
          spans: parsed.spans ?? [],
          memory: parsed.memory ?? [],
          frames: parsed.frames ?? [],
        };
      } catch {
        this.#results = { ...EMPTY };
      }
    }
    return this.#results;
  }

  #persist(kind: string, entry: unknown) {
    const stored = this.#stored;
    this.#results = {
      spans: keepLast(stored.spans, PERF_TRACE_MAX_RESULTS),
      memory: keepLast(stored.memory, PERF_TRACE_MAX_RESULTS),
      frames: keepLast(stored.frames, PERF_TRACE_MAX_RESULTS),
    };
    try {
      this.#deps.save(JSON.stringify(this.#results));
    } catch {
      // The trace never breaks the app; the console line below still lands.
    }
    this.#deps.log(
      `${PERF_TRACE_LOG_TAG} ${JSON.stringify({ kind, ...(entry as object) })}`,
    );
  }

  /** When JavaScript started, on the trace's clock. */
  get startedAt(): number {
    return this.#startedAt;
  }

  /**
   * Opens a span, replacing one of the same name that never ended (a tap the
   * user gave up on). `start` and `preMs` let a span begin before its caller
   * ran: the cold start begins with the process.
   */
  begin(name: SpanName, meta: Meta = {}, start = this.#deps.now(), preMs = 0) {
    this.#active.set(name, { start, preMs, steps: {}, meta: { ...meta } });
  }

  isActive(name: SpanName): boolean {
    return this.#active.has(name);
  }

  /** When an open span started, on the trace's clock. */
  spanStart(name: SpanName): number | undefined {
    return this.#active.get(name)?.start;
  }

  now(): number {
    return this.#deps.now();
  }

  /** Notes when a named point inside an open span was reached; the first one counts. */
  step(name: SpanName, step: string) {
    const span = this.#active.get(name);
    if (!span || step in span.steps) return;
    span.steps[step] = Math.round(this.#deps.now() - span.start);
  }

  cancel(name: SpanName) {
    this.#active.delete(name);
    this.#prune();
  }

  /**
   * Closes an open span and records it; nothing when none is open. `at`
   * ends it earlier than now, for an end only known after the fact (the
   * player's first frame, worked out from its clock).
   */
  end(name: SpanName, meta: Meta = {}, at?: number): SpanResult | undefined {
    const span = this.#active.get(name);
    if (!span) return undefined;
    this.#active.delete(name);
    const end = Math.max(
      span.start,
      Math.min(at ?? Infinity, this.#deps.now()),
    );

    this.#dropStale();
    const overlapping = this.#requests.filter(
      (request) => request.start < end && (request.end ?? end) > span.start,
    );
    const networkMs = coveredMs(
      overlapping.map((request) => ({
        start: request.start,
        end: request.end ?? end,
      })),
      span.start,
      end,
    );
    const durationMs = end - span.start;
    const totalMs = span.preMs + durationMs;
    const requests = overlapping
      .map(
        (request): SpanRequest => ({
          kind: request.kind,
          path: request.path,
          startMs: Math.round(request.start - span.start),
          ms: Math.round((request.end ?? end) - request.start),
          ...(request.status === undefined ? {} : { status: request.status }),
        }),
      )
      .sort((a, b) => b.ms - a.ms)
      .slice(0, PERF_TRACE_REQUESTS_PER_SPAN);

    const result: SpanResult = {
      name,
      at: this.#deps.wallClock(),
      preMs: Math.round(span.preMs),
      totalMs: Math.round(totalMs),
      networkMs: Math.round(networkMs),
      appMs: Math.round(totalMs - networkMs),
      steps: span.steps,
      requestCount: overlapping.length,
      requests,
      meta: { ...span.meta, ...meta },
    };
    this.#stored.spans.push(result);
    this.#persist("span", result);
    this.#prune();
    return result;
  }

  /**
   * Notes a request starting; call what it returns when it finished, with
   * the status or what went wrong.
   */
  request(kind: RequestKind, url: string): (status?: string | number) => void {
    const record: RequestRecord = {
      kind,
      path: requestPath(url),
      start: this.#deps.now(),
    };
    this.#requests.push(record);
    if (this.#requests.length > PERF_TRACE_MAX_REQUESTS) {
      this.#requests = keepLast(this.#requests, PERF_TRACE_MAX_REQUESTS);
    }
    return (status) => {
      if (record.end !== undefined) return;
      record.end = this.#deps.now();
      record.status = status;
      this.#prune();
    };
  }

  /** Open requests whose end never came stop counting (see the constant). */
  #dropStale() {
    const cutoff = this.#deps.now() - PERF_TRACE_STALE_REQUEST_MS;
    this.#requests = this.#requests.filter(
      (request) => request.end !== undefined || request.start >= cutoff,
    );
  }

  /** With no span open, finished requests can never count again. */
  #prune() {
    if (this.#active.size > 0) {
      const oldest = Math.min(
        ...[...this.#active.values()].map((span) => span.start),
      );
      this.#requests = this.#requests.filter(
        (request) => request.end === undefined || request.end >= oldest,
      );
    } else {
      this.#requests = this.#requests.filter(
        (request) => request.end === undefined,
      );
    }
  }

  memory(label: string, bytes: number) {
    if (!(bytes > 0)) return;
    const sample: MemorySample = {
      label,
      at: this.#deps.wallClock(),
      uptimeS: Math.round((this.#deps.now() - this.#startedAt) / 1000),
      mb: round1(bytes / (1024 * 1024)),
    };
    this.#stored.memory.push(sample);
    this.#persist("memory", sample);
  }

  frames(sample: Omit<FrameSample, "at">) {
    const entry: FrameSample = { ...sample, at: this.#deps.wallClock() };
    this.#stored.frames.push(entry);
    this.#persist("frames", entry);
  }

  results(): StoredResults {
    return this.#stored;
  }

  /** Medians and spread per span, memory label and frame label. */
  summary() {
    const { spans, memory, frames } = this.#stored;
    const groups = <T>(list: T[], key: (item: T) => string) => {
      const map = new Map<string, T[]>();
      for (const item of list) {
        const name = key(item);
        map.set(name, [...(map.get(name) ?? []), item]);
      }
      return map;
    };
    const spanSummary: Record<
      string,
      { total: Summary; network: Summary; app: Summary; pre?: Summary }
    > = {};
    for (const [name, list] of groups(spans, (span) => span.name)) {
      spanSummary[name] = {
        total: summarize(list.map((span) => span.totalMs))!,
        network: summarize(list.map((span) => span.networkMs))!,
        app: summarize(list.map((span) => span.appMs))!,
        ...(list.some((span) => span.preMs > 0)
          ? { pre: summarize(list.map((span) => span.preMs)) }
          : {}),
      };
    }
    const memorySummary: Record<string, Summary> = {};
    for (const [label, list] of groups(memory, (sample) => sample.label)) {
      memorySummary[label] = summarize(list.map((sample) => sample.mb))!;
    }
    const frameSummary: Record<string, Summary> = {};
    for (const [label, list] of groups(frames, (sample) => sample.label)) {
      frameSummary[label] = summarize(list.map((sample) => sample.droppedPct))!;
    }
    return {
      spans: spanSummary,
      memoryMb: memorySummary,
      droppedFramePct: frameSummary,
    };
  }

  clear() {
    this.#results = { spans: [], memory: [], frames: [] };
    try {
      this.#deps.save(JSON.stringify(this.#results));
    } catch {
      // Nothing to do: the next result overwrites it.
    }
  }
}

const createTrace = (): PerfTrace | null => {
  if (!PERF_TRACE_ENABLED) return null;
  const { storage } = require("@/utils/mmkv") as typeof import("@/utils/mmkv");
  return new PerfTrace({
    now: () => performance.now(),
    wallClock: () => new Date().toISOString(),
    load: () => storage.getString(PERF_TRACE_STORAGE_KEY),
    save: (json) => storage.set(PERF_TRACE_STORAGE_KEY, json),
    log: (line) => console.info(line),
  });
};

/** The app's trace, or null in a build without it. */
export const perfTrace: PerfTrace | null = createTrace();

const NO_OP = () => {};

export const perfBegin = (name: SpanName, meta?: Meta) =>
  perfTrace?.begin(name, meta);
export const perfStep = (name: SpanName, step: string) =>
  perfTrace?.step(name, step);
export const perfEnd = (name: SpanName, meta?: Meta) =>
  perfTrace?.end(name, meta);
export const perfRequest = (
  kind: RequestKind,
  url: string,
): ((status?: string | number) => void) =>
  perfTrace ? perfTrace.request(kind, url) : NO_OP;

/**
 * A navigation is where a tap starts its wait: opening the reader starts the
 * first-page span. Called by `useAppRouter` for every push.
 */
export const perfNavigation = (href: unknown) => {
  if (!perfTrace) return;
  const pathname =
    typeof href === "string"
      ? href
      : (href as { pathname?: unknown } | null)?.pathname;
  if (typeof pathname === "string" && pathname.includes("manhwa-reader")) {
    perfTrace.begin("reader.firstPage");
  }
};
