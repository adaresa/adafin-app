/**
 * The phone's network in a flow test: Wi-Fi to begin with, and a switch that
 * takes it away. Offline, the app's requests fail as they do on a phone with
 * no connection, and NetInfo says so; the test's own reads of the server
 * (`testerFetch`, `testerAdapter`) still get through.
 *
 * The app's requests also keep cookies, per server, as the phone's HTTP
 * stack does: Seerr's session is a cookie the app never handles itself.
 *
 * `setup.ts` installs it: NetInfo is this module's, and the app's `fetch`
 * and axios adapter go through `appFetch` and `appAdapter`.
 */
import { act } from "@testing-library/react-native";
import type { AxiosAdapter } from "axios";
import { useSyncExternalStore } from "react";

type Listener = (state: NetState) => void;
type Fetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

interface NetState {
  type: string;
  isConnected: boolean;
  isInternetReachable: boolean;
  details: Record<string, unknown> | null;
}

const WIFI: NetState = {
  type: "wifi",
  isConnected: true,
  isInternetReachable: true,
  details: { isConnectionExpensive: false, ssid: null },
};
const NONE: NetState = {
  type: "none",
  isConnected: false,
  isInternetReachable: false,
  details: null,
};

let current = WIFI;
const listeners = new Set<Listener>();

/** The app's requests still waiting for an answer. */
const inFlight = new Set<Promise<unknown>>();

interface Hold {
  matches: (url: string) => boolean;
  caught: boolean;
  catch: () => void;
  release: () => void;
  released: Promise<void>;
}

const holds: Hold[] = [];

/** The app's requests a hold keeps back. */
const heldBack = new Set<Promise<unknown>>();

/**
 * Sends the app's request to `url` with `send`, counted as in flight until it
 * settles; a hold that matches it first keeps it back until released.
 */
const tracked = <T>(url: string, send: () => Promise<T>): Promise<T> => {
  const hold = holds.find((each) => !each.caught && each.matches(url));
  if (hold) {
    hold.caught = true;
    hold.catch();
  }
  const request = hold ? hold.released.then(send) : send();
  inFlight.add(request);
  if (hold) heldBack.add(request);
  const done = () => {
    inFlight.delete(request);
    heldBack.delete(request);
  };
  request.then(done, done);
  return request;
};

/** The phone's cookies, by origin: name to value. */
const jar = new Map<string, Map<string, string>>();

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

/** Keeps what `Set-Cookie` lines give, and drops what they expire. */
const keepCookies = (url: string, lines: readonly string[]) => {
  const origin = originOf(url);
  if (!origin || lines.length === 0) return;
  const cookies = jar.get(origin) ?? new Map<string, string>();
  for (const line of lines) {
    const [pair, ...attributes] = line.split(";").map((part) => part.trim());
    const split = pair.indexOf("=");
    if (split < 1) continue;
    const name = pair.slice(0, split);
    const expired = attributes.some((attribute) => {
      const [key, value = ""] = attribute.split("=");
      if (/^max-age$/i.test(key)) return Number(value) <= 0;
      if (/^expires$/i.test(key)) return Date.parse(value) < Date.now();
      return false;
    });
    if (expired) cookies.delete(name);
    else cookies.set(name, pair.slice(split + 1));
  }
  jar.set(origin, cookies);
};

/** The `Cookie` header the phone sends to `url`, if it holds any. */
const cookieFor = (url: string) => {
  const origin = originOf(url);
  const cookies = origin ? jar.get(origin) : undefined;
  if (!cookies || cookies.size === 0) return undefined;
  return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
};

const switchTo = async (state: NetState) => {
  await act(async () => {
    current = state;
    for (const listener of [...listeners]) await listener(state);
  });
};

export const network = {
  get online() {
    return current.isConnected;
  },
  /** The phone loses its connection: NetInfo says so, and requests fail. */
  goOffline: () => switchTo(NONE),
  /** The phone is back on Wi-Fi. */
  goOnline: () => switchTo(WIFI),
  /**
   * Waits until none of the app's requests is waiting for an answer, those
   * started meanwhile included. The app fires some without awaiting them (the
   * startup token check): end a session on the server only after this, or the
   * answer comes back to a test that is over. With `exceptHeld`, requests a
   * hold keeps back are not waited for.
   */
  async idle({ exceptHeld = false } = {}) {
    const waiting = () =>
      [...inFlight].filter((request) => !exceptHeld || !heldBack.has(request));
    for (let left = waiting(); left.length > 0; left = waiting()) {
      await Promise.allSettled(left);
    }
  },
  /**
   * Holds back the next app request whose URL matches, as a slow network
   * would, until `release()`. `caught` settles once one is held.
   */
  hold(matches: (url: string) => boolean) {
    let release = () => {};
    let caught = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hold: Hold = {
      matches,
      caught: false,
      catch: () => caught(),
      release: () => release(),
      released,
    };
    const held = new Promise<void>((resolve) => {
      caught = resolve;
    });
    holds.push(hold);
    return { held, release: async () => act(async () => hold.release()) };
  },
  /** Back on Wi-Fi with no cookies kept or requests held; call in `afterEach`. */
  reset() {
    current = WIFI;
    jar.clear();
    for (const hold of holds.splice(0)) hold.release();
  },
};

const NetInfo = {
  configure: () => {},
  fetch: async () => current,
  refresh: async () => current,
  /** As the real one: the listener hears the current state at once, then each change. */
  addEventListener: (listener: Listener) => {
    listeners.add(listener);
    void Promise.resolve().then(() => {
      if (listeners.has(listener)) listener(current);
    });
    return () => {
      listeners.delete(listener);
    };
  },
  useNetInfo: () =>
    useSyncExternalStore(
      (changed: () => void) => {
        const listener = () => changed();
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => current,
    ),
};

/** `@react-native-community/netinfo`, driven by `network`. */
export const netInfoModule = {
  __esModule: true,
  default: NetInfo,
  ...NetInfo,
  NetInfoStateType: {
    unknown: "unknown",
    none: "none",
    cellular: "cellular",
    wifi: "wifi",
    bluetooth: "bluetooth",
    ethernet: "ethernet",
    wimax: "wimax",
    vpn: "vpn",
    other: "other",
  },
};

const unreachable = () =>
  Object.assign(new TypeError("Network request failed"), {
    code: "ERR_NETWORK",
  });

let nodeFetch: Fetch | undefined;
let nodeAdapter: AxiosAdapter | undefined;

/** Hands the network Node's own `fetch` and axios adapter; `setup.ts` only. */
export const installNetwork = (fetchImpl: Fetch, adapter: AxiosAdapter) => {
  nodeFetch = fetchImpl;
  nodeAdapter = adapter;
};

const required = <T>(value: T | undefined): T => {
  if (!value) throw new Error("The flow network is not installed");
  return value;
};

const urlOf = (input: RequestInfo | URL) =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

/** The app's `fetch`: Node's, with the phone's cookies, while it is online. */
export const appFetch: Fetch = async (input, init) => {
  if (!network.online) throw unreachable();
  const url = urlOf(input);
  const headers = new Headers(init?.headers);
  const cookie = cookieFor(url);
  if (cookie && !headers.has("Cookie")) headers.set("Cookie", cookie);
  const response = await tracked(url, () =>
    required(nodeFetch)(input, { ...init, headers }),
  );
  keepCookies(url, response.headers.getSetCookie());
  return response;
};

/** The app's axios adapter: Node's, with the phone's cookies, while it is online. */
export const appAdapter: AxiosAdapter = async (config) => {
  if (!network.online) throw unreachable();
  const url = new URL(config.url ?? "", config.baseURL).href;
  const cookie = cookieFor(url);
  if (cookie && !config.headers.has("Cookie")) {
    config.headers.set("Cookie", cookie);
  }
  const keep = (lines: unknown) =>
    keepCookies(url, Array.isArray(lines) ? (lines as string[]) : []);
  try {
    const response = await tracked(url, () => required(nodeAdapter)(config));
    keep(response.headers["set-cookie"]);
    return response;
  } catch (error) {
    keep(
      (error as { response?: { headers?: Record<string, unknown> } }).response
        ?.headers?.["set-cookie"],
    );
    throw error;
  }
};

/** The test's own `fetch`, for reading the server whatever the phone's network. */
export const testerFetch: Fetch = (input, init) =>
  required(nodeFetch)(input, init);

/** The test's own axios adapter, for the same. */
export const testerAdapter: AxiosAdapter = (config) =>
  required(nodeAdapter)(config);
