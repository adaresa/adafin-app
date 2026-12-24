import NetInfo from "@react-native-community/netinfo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { BITRATE_AHEAD_DELAY_MS } from "@/constants/Bitrate";
import { processesAtom } from "@/providers/DownloadProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { settingsAtom } from "@/utils/atoms/settings";
import { defaultValues } from "@/utils/atoms/settingsSchema";
import { enterVideoSession } from "@/utils/videoSession";
import { useBitrateAhead } from "./useBitrateAhead";

const mockDetect = jest.fn(async (..._args: unknown[]) => 1);
jest.mock("@/utils/jellyfin/bitrateTest", () => ({
  detectBitrate: (...args: unknown[]) => mockDetect(...args),
}));
jest.mock("@/providers/DownloadProvider", () => ({
  processesAtom: jest.requireActual("jotai").atom([]),
}));
jest.mock("@/providers/JellyfinProvider", () => ({
  apiAtom: jest.requireActual("jotai").atom(null),
}));

let mockChapters: object[] = [];
jest.mock("@/features/manhwa/downloads/downloads", () => ({
  downloadIndex: { all: () => mockChapters },
}));

const api = { basePath: "https://jellyfin.example.com", accessToken: "t" };
let store: ReturnType<typeof createStore>;
let client: QueryClient;
const Wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  </Provider>
);
const start = () => renderHook(() => useBitrateAhead(), { wrapper: Wrapper });
const wait = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(BITRATE_AHEAD_DELAY_MS);
  });
const onNetwork = (state: object) =>
  jest.mocked(NetInfo.fetch).mockResolvedValue(state as never);

beforeEach(() => {
  jest.useFakeTimers();
  store = createStore();
  store.set(apiAtom as never, api as never);
  store.set(settingsAtom, { ...defaultValues });
  client = new QueryClient();
  onNetwork({ type: "wifi", isConnected: true, details: {} });
});
afterEach(() => jest.useRealTimers());

test("measures the link once the app is quiet", async () => {
  await start();
  expect(mockDetect).not.toHaveBeenCalled();
  await wait();
  // Not forced: a measure that still counts is not taken again.
  expect(mockDetect).toHaveBeenCalledWith(api, false, expect.anything(), {
    ahead: true,
  });
  await wait();
  expect(mockDetect).toHaveBeenCalledTimes(1);
});

test.each([
  ["mobile data", { type: "cellular", isConnected: true, details: {} }],
  [
    "a metered Wi-Fi",
    {
      type: "wifi",
      isConnected: true,
      details: { isConnectionExpensive: true },
    },
  ],
  ["no network", { type: "none", isConnected: false, details: null }],
])("leaves %s alone", async (_case, network) => {
  onNetwork(network);
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
});

test("measures nothing for a chosen quality", async () => {
  store.set(settingsAtom, {
    ...defaultValues,
    defaultBitrate: { key: "8 Mb/s", value: 8_000_000 },
  });
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
});

test("waits for a download", async () => {
  store.set(processesAtom, [{} as never]);
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
  store.set(processesAtom, []);
  await wait();
  expect(mockDetect).toHaveBeenCalledTimes(1);
});

test("waits for a chapter download, not for a paused one", async () => {
  mockChapters = [{ job: { state: "downloading" } }];
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
  mockChapters = [{ job: { state: "paused" } }, {}];
  await wait();
  expect(mockDetect).toHaveBeenCalledTimes(1);
  mockChapters = [];
});

test("measures nothing in a browser, whose player has no Auto", async () => {
  const os = jest.replaceProperty(Platform, "OS", "web" as never);
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
  os.restore();
});

test("waits for an open video to close", async () => {
  const leave = enterVideoSession();
  await start();
  await wait();
  expect(mockDetect).not.toHaveBeenCalled();
  await act(async () => leave());
  await wait();
  expect(mockDetect).toHaveBeenCalledTimes(1);
});
