import NetInfo from "@react-native-community/netinfo";
import { renderHook, waitFor } from "@testing-library/react-native";
import { useSegments } from "expo-router";
import {
  isOffline,
  launchDecision,
  resetOfflineStart,
  useOfflineStart,
} from "./offlineStart";

const mockNavigate = jest.fn();

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ navigate: mockNavigate }),
}));
jest.mock("expo-router", () => ({ useSegments: jest.fn() }));

const HOME = ["(auth)", "(tabs)", "(home)"];
const OFFLINE = { isConnected: false, isInternetReachable: false };
const ONLINE = { isConnected: true, isInternetReachable: true };

const answer = (state: object) =>
  jest.mocked(NetInfo.fetch).mockResolvedValue(state as never);

beforeEach(() => {
  jest.clearAllMocks();
  resetOfflineStart();
  jest.mocked(useSegments).mockReturnValue(HOME as never);
});

describe("isOffline", () => {
  test("no network, or a network that reaches nothing", () => {
    expect(isOffline(OFFLINE)).toBe(true);
    expect(isOffline({ isConnected: true, isInternetReachable: false })).toBe(
      true,
    );
  });

  // Reachability is null until NetInfo has checked: not a reason to move.
  test("connected, or not known yet", () => {
    expect(isOffline(ONLINE)).toBe(false);
    expect(isOffline({ isConnected: true, isInternetReachable: null })).toBe(
      false,
    );
    expect(isOffline({ isConnected: null, isInternetReachable: null })).toBe(
      false,
    );
  });
});

describe("launchDecision", () => {
  test("opens Downloads only from Home's root", () => {
    expect(launchDecision(true, HOME)).toBe("downloads");
    expect(launchDecision(true, [...HOME, "items", "page"])).toBe("stay");
    expect(launchDecision(true, ["(auth)", "(tabs)", "(manhwa)"])).toBe("stay");
    expect(launchDecision(false, HOME)).toBe("stay");
  });

  // At launch the check can answer while the tabs layout is still sending
  // "/" on to Home; navigating then loses to that redirect.
  test("waits while the tabs are on their way to Home", () => {
    expect(launchDecision(true, ["(auth)", "(tabs)"])).toBe("wait");
    expect(launchDecision(false, ["(auth)", "(tabs)"])).toBe("wait");
  });
});

describe("useOfflineStart", () => {
  test("opens Downloads when the app starts offline", async () => {
    answer(OFFLINE);
    await renderHook(() => useOfflineStart());

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(saved)"),
    );
  });

  test("stays on Home online", async () => {
    answer(ONLINE);
    await renderHook(() => useOfflineStart());

    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());
    await Promise.resolve();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  // The tabs layout remounts (a sign-in, an account switch): a launch is
  // decided once, and losing the network later never moves the user.
  test("decides once per launch", async () => {
    answer(ONLINE);
    const first = await renderHook(() => useOfflineStart());
    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalledTimes(1));
    await first.unmount();

    answer(OFFLINE);
    await renderHook(() => useOfflineStart());
    await Promise.resolve();
    expect(NetInfo.fetch).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  // Development mounts, cleans up and mounts every effect again.
  test("survives an effect that is cleaned up and run again", async () => {
    const pending: ((state: object) => void)[] = [];
    jest
      .mocked(NetInfo.fetch)
      .mockImplementation(
        () => new Promise((resolve) => pending.push(resolve as never)) as never,
      );
    const first = await renderHook(() => useOfflineStart());
    await first.unmount();
    await renderHook(() => useOfflineStart());
    for (const settle of pending) settle(OFFLINE);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(saved)"),
    );
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  test("opens Downloads once the tabs reach Home", async () => {
    answer(OFFLINE);
    jest.mocked(useSegments).mockReturnValue(["(auth)", "(tabs)"] as never);
    const { rerender } = await renderHook(() => useOfflineStart());
    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());
    await Promise.resolve();
    expect(mockNavigate).not.toHaveBeenCalled();

    jest.mocked(useSegments).mockReturnValue(HOME as never);
    await rerender({});
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(saved)"),
    );
  });

  test("leaves a tab the user picked while it checked", async () => {
    let settle: (state: object) => void = () => {};
    jest.mocked(NetInfo.fetch).mockReturnValue(
      new Promise((resolve) => {
        settle = resolve as never;
      }) as never,
    );
    const { rerender } = await renderHook(() => useOfflineStart());
    jest
      .mocked(useSegments)
      .mockReturnValue(["(auth)", "(tabs)", "(manhwa)"] as never);
    await rerender({});

    settle(OFFLINE);
    await Promise.resolve();
    await Promise.resolve();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
