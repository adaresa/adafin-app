/**
 * The phone's network in a flow test: Wi-Fi to begin with, and a switch that
 * takes it away. Offline, the app's requests fail as they do on a phone with
 * no connection, and NetInfo says so; the test's own reads of the server
 * (`testerFetch`, `testerAdapter`) still get through.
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
  /** Back on Wi-Fi, with nothing listening; call in `afterEach`. */
  reset() {
    current = WIFI;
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

/** The app's `fetch`: Node's, while the phone is online. */
export const appFetch: Fetch = (input, init) =>
  network.online
    ? required(nodeFetch)(input, init)
    : Promise.reject(unreachable());

/** The app's axios adapter: Node's, while the phone is online. */
export const appAdapter: AxiosAdapter = (config) =>
  network.online
    ? required(nodeAdapter)(config)
    : Promise.reject(unreachable());

/** The test's own `fetch`, for reading the server whatever the phone's network. */
export const testerFetch: Fetch = (input, init) =>
  required(nodeFetch)(input, init);

/** The test's own axios adapter, for the same. */
export const testerAdapter: AxiosAdapter = (config) =>
  required(nodeAdapter)(config);
