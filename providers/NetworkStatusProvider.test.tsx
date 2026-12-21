import NetInfo from "@react-native-community/netinfo";
import { act, render, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus, Text } from "react-native";
import {
  SERVER_CHECK_CONFIRM_MS,
  SERVER_RECHECK_MIN_MS,
} from "@/constants/Network";
import { jellyfinProbe } from "@/utils/serverUrl/probes/jellyfin";
import {
  NetworkStatusProvider,
  useNetworkStatus,
} from "./NetworkStatusProvider";

const mockProbe = jest.mocked(jellyfinProbe);

let mockNetState = { isConnected: true };

const mockAddEventListener = NetInfo.addEventListener as jest.Mock;

jest.mock("@/providers/JellyfinProvider", () => ({
  apiAtom: jest
    .requireActual("jotai")
    .atom({ basePath: "https://jellyfin.example.com" }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ServerState = () => (
  <Text>{String(useNetworkStatus().serverConnected)}</Text>
);

const mount = async () => {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <NetworkStatusProvider>
        <ServerState />
      </NetworkStatusProvider>
    </QueryClientProvider>,
  );
  await act(async () => {});
};

const appStateListeners = new Set<(state: AppStateStatus) => void>();

describe("NetworkStatusProvider", () => {
  beforeEach(() => {
    appStateListeners.clear();
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        const listen = listener as (state: AppStateStatus) => void;
        appStateListeners.add(listen);
        return { remove: () => appStateListeners.delete(listen) } as never;
      });
    mockProbe.mockReset();
    mockProbe.mockResolvedValue({ status: "ok" });
    mockNetState = { isConnected: true };
    // Like the real library, a new subscriber is handed the current state at once.
    mockAddEventListener.mockReset();
    mockAddEventListener.mockImplementation(
      (handler: (state: { isConnected: boolean }) => void) => {
        handler(mockNetState);
        return () => undefined;
      },
    );
  });

  // The subscription already delivers the current state, so a separate
  // NetInfo.fetch() sent every probe twice.
  it("probes the server once when it subscribes while connected", async () => {
    await mount();

    expect(mockProbe).toHaveBeenCalledTimes(1);
  });

  it("reports the server unreachable while the device is offline", async () => {
    mockNetState = { isConnected: false };

    await mount();

    expect(mockProbe).not.toHaveBeenCalled();
    expect(screen.getByText("false")).toBeTruthy();
  });

  describe("when the server does not answer", () => {
    const advance = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });
    const down = () => mockProbe.mockResolvedValue({ status: "unreachable" });
    const up = () => mockProbe.mockResolvedValue({ status: "ok" });

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    // Home gave way to its offline page for one request lost on a weak connection.
    it("does not believe a single failed check", async () => {
      mockProbe.mockResolvedValueOnce({ status: "unreachable" });
      await mount();
      expect(screen.getByText("true")).toBeTruthy();

      await advance(SERVER_CHECK_CONFIRM_MS);

      expect(mockProbe).toHaveBeenCalledTimes(2);
      expect(screen.getByText("true")).toBeTruthy();
    });

    // It stayed offline until the phone changed networks or the user pulled to refresh.
    it("finds the server again by itself once it answers", async () => {
      down();
      await mount();
      await advance(SERVER_CHECK_CONFIRM_MS);
      expect(screen.getByText("false")).toBeTruthy();

      up();
      await advance(SERVER_RECHECK_MIN_MS);

      expect(screen.getByText("true")).toBeTruthy();
    });

    it("waits longer each time, and stops once the server answered", async () => {
      down();
      await mount();
      await advance(SERVER_CHECK_CONFIRM_MS);
      mockProbe.mockClear();

      await advance(SERVER_RECHECK_MIN_MS);
      expect(mockProbe).toHaveBeenCalledTimes(1);
      await advance(SERVER_RECHECK_MIN_MS);
      expect(mockProbe).toHaveBeenCalledTimes(1);
      up();
      await advance(SERVER_RECHECK_MIN_MS);
      expect(mockProbe).toHaveBeenCalledTimes(2);

      await advance(10 * 60_000);
      expect(mockProbe).toHaveBeenCalledTimes(2);
    });

    it("asks nothing in the background, and at once on return", async () => {
      const go = (state: AppStateStatus) =>
        act(async () => {
          for (const listener of [...appStateListeners]) listener(state);
        });
      down();
      await mount();
      await advance(SERVER_CHECK_CONFIRM_MS);
      await go("background");
      mockProbe.mockClear();

      await advance(10 * 60_000);
      expect(mockProbe).not.toHaveBeenCalled();

      up();
      await go("active");
      expect(mockProbe).toHaveBeenCalledTimes(1);
      expect(screen.getByText("true")).toBeTruthy();
    });

    it("ignores an answer that arrives after the device went offline", async () => {
      let emit: (state: { isConnected: boolean }) => void = () => undefined;
      mockAddEventListener.mockImplementation((handler) => {
        emit = handler;
        handler(mockNetState);
        return () => undefined;
      });
      let answer: (value: { status: "ok" }) => void = () => undefined;
      mockProbe.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await mount();
      await act(async () => emit({ isConnected: false }));
      await act(async () => answer({ status: "ok" }));

      expect(screen.getByText("false")).toBeTruthy();
    });
  });
});
