import type { Api } from "@jellyfin/sdk";
import { getSystemApi } from "@jellyfin/sdk/lib/utils/api";
import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { fetch } from "expo/fetch";
import { AppState } from "react-native";
import {
  AUTO_BITRATE_MEASURES_STORAGE_KEY,
  AUTO_BITRATE_TTL_CHOICES,
  BITRATE_DETECTION_RETRY_MS,
  BITRATE_REQUEST_TIMEOUT_MS,
  BITRATE_TEST_CACHE_CONTROL,
  BITRATE_TEST_PATH,
  BITRATE_TESTS,
  MAX_DETECTED_BITRATE,
} from "@/constants/Bitrate";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { isPlainObject } from "@/utils/errors";
import { storage } from "@/utils/mmkv";
import { isVideoSessionOpen } from "@/utils/videoSession";
import {
  type AutoBitrateOptions,
  autoBitrateOptions,
} from "./autoBitrateOptions";

const DEFAULT_AUTO_BITRATE_OPTIONS = autoBitrateOptions(undefined);

/** The raw rate, so new settings apply to it without measuring again. */
type Measure = { rate?: number; inNetwork: boolean; at: number };

/** A detection that measured nothing: why, and the measure that stood in. */
type Failure = {
  at: number;
  cause: string;
  fallback: Pick<Measure, "rate" | "inNetwork">;
};

/**
 * Auto's measures, per server address and per network: one address is reached
 * over Wi-Fi and cellular alike, so one link's rate says nothing of another.
 * Stored, so a network measured lately is not measured again.
 */
type Measures = Record<string, Record<string, Measure>>;
let measures: Measures = {};
let measuresLoaded = false;
const failed = new Map<string, Failure>();

/** `ahead`: measured before anyone asked to play. `awaited`: a Play waits on it by now. */
type Run = { ahead: boolean; awaited: boolean };
const inProgress = new Map<string, Run & { detection: Promise<number> }>();

const failureKey = (basePath: string, net: string) => `${basePath}\n${net}`;

/** A measure is dropped once no setting can use it any more. */
const MEASURE_MAX_AGE_MS = Math.max(...AUTO_BITRATE_TTL_CHOICES) * 60_000;

const isMeasure = (value: unknown): value is Measure =>
  isPlainObject(value) &&
  typeof value.at === "number" &&
  typeof value.inNetwork === "boolean" &&
  // A rate of nothing would ask the server for no cap at all.
  (value.rate === undefined ||
    (typeof value.rate === "number" && value.rate > 0));

const putMeasure = (
  target: Measures,
  server: string,
  net: string,
  measure: Measure,
) => {
  const byNetwork = target[server] ?? {};
  byNetwork[net] = measure;
  target[server] = byNetwork;
};

const loadMeasures = () => {
  if (measuresLoaded) return;
  measuresLoaded = true;
  try {
    const stored: unknown = JSON.parse(
      storage.getString(AUTO_BITRATE_MEASURES_STORAGE_KEY) ?? "{}",
    );
    if (!isPlainObject(stored)) return;
    for (const [server, byNetwork] of Object.entries(stored)) {
      if (!isPlainObject(byNetwork)) continue;
      for (const [net, measure] of Object.entries(byNetwork)) {
        if (isMeasure(measure)) putMeasure(measures, server, net, measure);
      }
    }
  } catch {
    // Unreadable: measured again.
  }
};

const measureOn = (basePath: string, net: string): Measure | undefined => {
  loadMeasures();
  return measures[basePath]?.[net];
};

const keepMeasure = (basePath: string, net: string, measure: Measure) => {
  loadMeasures();
  putMeasure(measures, basePath, net, measure);
  const now = Date.now();
  const kept: Measures = {};
  for (const [server, byNetwork] of Object.entries(measures)) {
    for (const [key, value] of Object.entries(byNetwork)) {
      if (now - value.at <= MEASURE_MAX_AGE_MS) {
        putMeasure(kept, server, key, value);
      }
    }
  }
  measures = kept;
  storage.set(AUTO_BITRATE_MEASURES_STORAGE_KEY, JSON.stringify(kept));
};

// A detection that outlives its network is not kept: part ran on the next.
let network: string | undefined;
let networkChanges = 0;
let watchingNetwork = false;

// Mobile data has no address, so generation and carrier stand in; a Wi-Fi's
// name needs the location permission, so address and subnet do without it.
const networkKey = (state: NetInfoState | null | undefined) => {
  const details = state?.details as {
    ipAddress?: string;
    subnet?: string;
    ssid?: string;
    cellularGeneration?: string | null;
    carrier?: string | null;
  } | null;
  return [
    state?.type ?? "unknown",
    state?.isConnected,
    details?.ipAddress ?? "",
    details?.subnet ?? "",
    details?.ssid ?? "",
    details?.cellularGeneration ?? "",
    details?.carrier ?? "",
  ].join("|");
};

const watchNetwork = () => {
  if (watchingNetwork) return;
  watchingNetwork = true;
  NetInfo.addEventListener((state) => {
    const key = networkKey(state);
    if (network !== undefined && key !== network) networkChanges += 1;
    network = key;
  });
  // iOS may not report a change made while the app was away: ask again.
  AppState.addEventListener("change", (state) => {
    if (state !== "active") return;
    network = undefined;
    networkChanges += 1;
  });
};

const currentNetwork = async (): Promise<string> => {
  watchNetwork();
  if (network !== undefined) return network;
  const key = networkKey(await NetInfo.fetch());
  network ??= key;
  return network;
};

/** Before the settings read `lastDetection`: it shows this network's measure. */
export const ensureNetworkKnown = async (): Promise<void> => {
  await currentNetwork();
};

const isInServerNetwork = async (api: Api): Promise<boolean> => {
  try {
    const { data } = await getSystemApi(api).getEndpointInfo({
      timeout: BITRATE_REQUEST_TIMEOUT_MS,
    });
    return data.IsInNetwork === true;
  } catch {
    // The tests run without it, short of the in-network floor.
    return false;
  }
};

const toBitsPerSecond = (bytes: number, ms: number) =>
  Math.round((bytes * 8 * 1000) / ms);

/**
 * Timed from the headers to the end of the body, so latency is left out;
 * expo/fetch streams the body, axios and RN fetch hand it over whole. Bytes
 * are counted as they come: Jellyfin rounds the size up to a power of two. A
 * body cut at the deadline is measured on what arrived. The request is aborted
 * at the end, or iOS keeps downloading behind the stream. Custom headers go
 * along, since a gateway may require them.
 */
const measureRate = async (api: Api, bytes: number): Promise<number> => {
  const url = api.getUri(BITRATE_TEST_PATH, { Size: bytes });
  const abort = new AbortController();
  let atDeadline = () => abort.abort();
  const deadline = setTimeout(() => atDeadline(), BITRATE_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: abort.signal,
      headers: {
        Authorization: api.authorizationHeader,
        "Cache-Control": BITRATE_TEST_CACHE_CONTROL,
        ...getJellyfinHeadersForUrl(url, api.basePath),
      },
    });
    if (!response.ok || !response.body) {
      throw new Error(`The bitrate test answered ${response.status}`);
    }
    const start = performance.now();
    const reader = response.body.getReader();
    const cut: { at?: number } = {};
    atDeadline = () => {
      cut.at = performance.now();
      reader.cancel().catch(() => {});
    };
    let received = 0;
    while (cut.at === undefined) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
    }
    // A rate of nothing would ask the server for a stream at no bitrate.
    if (received === 0) {
      throw new Error("The bitrate test sent nothing before its deadline");
    }
    return toBitsPerSecond(received, (cut.at ?? performance.now()) - start);
  } finally {
    clearTimeout(deadline);
    abort.abort();
  }
};

const describeError = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** What the last test measured, if one did, and why the next one failed. */
const runTests = async (
  api: Api,
): Promise<{ rate?: number; cause?: string }> => {
  let rate: number | undefined;
  for (const test of BITRATE_TESTS) {
    try {
      rate = await measureRate(api, test.bytes);
    } catch (error) {
      return { rate, cause: describeError(error) };
    }
    if (rate < test.stopBelow) break;
  }
  return { rate };
};

const toBitrate = (
  measure: Pick<Measure, "rate" | "inNetwork">,
  options: AutoBitrateOptions,
): number | undefined => {
  let bitrate =
    measure.rate === undefined
      ? undefined
      : Math.round(measure.rate * options.ratio);
  if (measure.inNetwork && options.inNetworkMinBitrate > 0) {
    bitrate = Math.max(bitrate ?? 0, options.inNetworkMinBitrate);
  }
  return bitrate === undefined
    ? undefined
    : Math.min(bitrate, MAX_DETECTED_BITRATE);
};

const failure = (cause: string) =>
  new Error(`The bitrate test could not measure the server: ${cause}`);

export type DetectionContext = {
  /** A stream still plays over the link and would drag the measure down. */
  linkInUse?: boolean;
  /** Measured before a Play asks, which must never be worse off for it. */
  ahead?: boolean;
};

const detect = async (
  api: Api,
  net: string,
  options: AutoBitrateOptions,
  keep: boolean,
  run: Run,
): Promise<number> => {
  const changesAtStart = networkChanges;
  // In parallel, so the network check adds no round trip before the tests.
  const [inNetwork, { rate, cause }] = await Promise.all([
    isInServerNetwork(api),
    runTests(api),
  ]);
  const sameNetwork =
    keep && changesAtStart === networkChanges && network === net;
  const unasked = run.ahead && !run.awaited;
  if (rate !== undefined) {
    const measure = { rate, inNetwork, at: Date.now() };
    // A video that opened without waiting for this took some of the link.
    if (sameNetwork && !(unasked && isVideoSessionOpen())) {
      keepMeasure(api.basePath, net, measure);
      failed.delete(failureKey(api.basePath, net));
    }
    return toBitrate(measure, options) as number;
  }
  // The earlier measure stands with its own time, not restamped. The failure
  // is remembered a while so the next plays do not each rerun the tests.
  const before = sameNetwork ? measureOn(api.basePath, net) : undefined;
  const fallback = {
    rate: before?.rate,
    inNetwork: inNetwork || !!before?.inNetwork,
  };
  const bitrate = toBitrate(fallback, options);
  const why = cause ?? "no test ran";
  // Not from a measure ahead: the next Play tries for itself.
  if (sameNetwork && !run.ahead) {
    failed.set(failureKey(api.basePath, net), {
      at: Date.now(),
      cause: why,
      fallback,
    });
  }
  if (bitrate === undefined) throw failure(why);
  return bitrate;
};

/**
 * What the settings show of Auto on this network: the current bitrate and when
 * it was measured, or why the later detection failed. Empty until the network
 * is known (`ensureNetworkKnown`).
 */
export const lastDetection = (
  api: Api,
  options: AutoBitrateOptions = DEFAULT_AUTO_BITRATE_OPTIONS,
): { bitrate?: number; at?: number; failure?: string } => {
  if (network === undefined) return {};
  const measure = measureOn(api.basePath, network);
  const lastFailure = failed.get(failureKey(api.basePath, network));
  return {
    ...(measure && { bitrate: toBitrate(measure, options), at: measure.at }),
    ...(lastFailure &&
      (!measure || lastFailure.at >= measure.at) && {
        failure: lastFailure.cause,
      }),
  };
};

/** Keeps a rate (bits/s) a playback showed as this network's measure. */
export const keepPlaybackRate = (api: Api, rate: number): void => {
  if (network === undefined || !(rate > 0)) return;
  const before = measureOn(api.basePath, network);
  keepMeasure(api.basePath, network, {
    rate,
    inNetwork: before?.inNetwork ?? false,
    at: Date.now(),
  });
  failed.delete(failureKey(api.basePath, network));
};

const resolveDetection = async (
  api: Api,
  force: boolean,
  options: AutoBitrateOptions,
  linkInUse: boolean,
  run: Run,
): Promise<number> => {
  const net = await currentNetwork();
  const now = Date.now();
  const last = measureOn(api.basePath, net);
  if (!force && last && now - last.at <= options.ttlMs) {
    return toBitrate(last, options) as number;
  }
  const lastFailure = failed.get(failureKey(api.basePath, net));
  if (
    !force &&
    lastFailure &&
    now - lastFailure.at <= BITRATE_DETECTION_RETRY_MS
  ) {
    const bitrate = toBitrate(lastFailure.fallback, options);
    if (bitrate === undefined) throw failure(lastFailure.cause);
    return bitrate;
  }
  const away =
    AppState.currentState === "background" ||
    AppState.currentState === "inactive";
  if (away || linkInUse) {
    const before = last && toBitrate(last, options);
    if (before !== undefined) return before;
    if (away) throw failure("the app is not in the foreground");
  }
  // A measure taken under a stream is not kept: its low rate would stand.
  return detect(api, net, options, !linkInUse, run);
};

/**
 * The bitrate to stream at, measured again once this network's measure is
 * older than the settings allow, or when `force`d; concurrent callers share
 * one run. Nothing is measured out of the foreground: Android pauses JS timers
 * there, so a test's deadline never fires.
 */
export const detectBitrate = (
  api: Api,
  force = false,
  options: AutoBitrateOptions = DEFAULT_AUTO_BITRATE_OPTIONS,
  context: DetectionContext = {},
): Promise<number> => {
  const running = inProgress.get(api.basePath);
  if (running) {
    if (!running.ahead || context.ahead) return running.detection;
    running.awaited = true;
    // It may have begun while the server was still waking.
    return running.detection.catch(() =>
      detectBitrate(api, force, options, context),
    );
  }

  const run: Run = { ahead: context.ahead === true, awaited: false };
  const detection = resolveDetection(
    api,
    force,
    options,
    context.linkInUse === true,
    run,
  ).finally(() => {
    inProgress.delete(api.basePath);
  });
  inProgress.set(api.basePath, Object.assign(run, { detection }));
  return detection;
};
