import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { AppState } from "react-native";
import { chosenDeviceAtom, chosenDeviceIdAtom } from "./playDevices";
import { RemoteWatcher } from "./RemoteWatcher";
import {
  remoteOpenAtom,
  remoteSnapshotAtom,
  stoppedSessionAtom,
} from "./remoteAtoms";

jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ deviceInfo: { id: "phone" } }, { Id: "me" }),
);
const mockGetSessions = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api/session-api", () => ({
  getSessionApi: () => ({ getSessions: mockGetSessions }),
}));
let mockReport: (data: unknown) => void = () => {};
const mockSend = jest.fn();
let mockConnected = true;
const mockSubscribe = (_type: string, listener: typeof mockReport) => {
  mockReport = listener;
  return () => {};
};
jest.mock("@/providers/WebSocketProvider", () => ({
  useWebSocketContext: () => ({
    isConnected: mockConnected,
    subscribe: mockSubscribe,
    sendMessage: mockSend,
  }),
}));

const tv = (item: string | null): SessionInfoDto => ({
  Id: "tv",
  UserId: "me",
  DeviceId: "shield",
  SupportsRemoteControl: true,
  PlayableMediaTypes: ["Audio", "Video"],
  NowPlayingItem: item ? { Id: item, MediaType: "Video" } : undefined,
  PlayState: { IsPaused: true },
});

let store: ReturnType<typeof createStore>;
const ui = () => (
  <Provider store={store}>
    <RemoteWatcher />
  </Provider>
);
const playing = () => store.get(remoteSnapshotAtom)?.session.NowPlayingItem.Id;
const report = (...sessions: SessionInfoDto[]) =>
  act(async () => mockReport(sessions));
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  AppState.currentState = "active";
  store = createStore();
  mockConnected = true;
  mockSend.mockClear();
  mockGetSessions.mockReset().mockResolvedValue({ data: [] });
});
afterEach(() => jest.useRealTimers());

test("finds a TV that was paused before the app opened", async () => {
  mockGetSessions.mockResolvedValue({ data: [tv("film")] });
  await render(ui());
  await wait(0);
  expect(mockGetSessions).toHaveBeenCalledWith({ controllableByUserId: "me" });
  expect(playing()).toBe("film");
});

test("asks more often while the remote is open, never twice at once", async () => {
  await render(ui());
  await act(async () => store.set(remoteOpenAtom, true));
  expect(mockSend.mock.calls.map(([message]) => message)).toEqual([
    { MessageType: "SessionsStart", Data: "0,5000" },
    { MessageType: "SessionsStop", Data: "" },
    { MessageType: "SessionsStart", Data: "0,1500" },
  ]);
});

test("holds on between two episodes, and lets go when none follows", async () => {
  await render(ui());
  await report(tv("one"));
  await report(tv(null));
  expect(store.get(remoteSnapshotAtom)?.between).toBe(true);
  await wait(3000);
  await report(tv("two"));
  await wait(20_000);
  expect(playing()).toBe("two");
  expect(store.get(remoteSnapshotAtom)?.between).toBeUndefined();

  await report(tv(null));
  await wait(6000);
  // More reports of nothing don't start the wait again.
  await report(tv(null));
  await wait(5000);
  expect(playing()).toBeUndefined();
});

test("lets go at once when the device is gone", async () => {
  await render(ui());
  await report(tv("film"));
  await report();
  expect(playing()).toBeUndefined();
});

test("a TV stopped from here doesn't come back with its last report", async () => {
  await render(ui());
  store.set(stoppedSessionAtom, { id: "tv", at: Date.now() });
  await report(tv("film"));
  expect(playing()).toBeUndefined();
  await wait(7000);
  await report(tv("another"));
  expect(playing()).toBe("another");
});

test("ignores an answer that is no list, and forgets a server it lost", async () => {
  const view = await render(ui());
  await report(tv("film"));
  await act(async () => mockReport("<html>"));
  expect(playing()).toBe("film");
  mockConnected = false;
  await view.rerender(ui());
  await wait(11_000);
  expect(playing()).toBeUndefined();
});

test("another device doesn't take over between two episodes", async () => {
  const other = { ...tv("other"), Id: "bedroom", DeviceId: "bedroom" };
  await render(ui());
  await report(tv("one"), other);
  await report(tv(null), other);
  expect(store.get(remoteSnapshotAtom)?.session.Id).toBe("tv");
  await report(other, tv("two"));
  expect(playing()).toBe("two");
  await report(tv(null), other);
  await wait(11_000);
  await report(tv(null), other);
  expect(playing()).toBe("other");
});

test("a locked phone keeps its remote until it hears from the server again", async () => {
  let change: (state: string) => void = () => {};
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    listener: typeof change,
  ) => {
    change = listener;
    return { remove: jest.fn() };
  }) as never);
  const switchTo = async (state: string) => {
    AppState.currentState = state as typeof AppState.currentState;
    await act(async () => change(state));
  };
  AppState.currentState = "active";
  const view = await render(ui());
  await report(tv("film"));
  await switchTo("background");
  mockConnected = false;
  await view.rerender(ui());
  await wait(600_000);
  expect(playing()).toBe("film");

  await switchTo("active");
  mockGetSessions.mockResolvedValue({ data: [tv("film")] });
  mockConnected = true;
  await view.rerender(ui());
  await wait(20_000);
  expect(playing()).toBe("film");

  // The server is out of reach on return.
  await switchTo("background");
  mockConnected = false;
  await view.rerender(ui());
  await switchTo("active");
  await wait(11_000);
  expect(playing()).toBeUndefined();
  jest.restoreAllMocks();
});

test("lets go when what plays can't be read after a lost connection", async () => {
  await render(ui());
  await report(tv("film"));
  await report(tv(null));
  mockGetSessions.mockRejectedValue(new Error("offline"));
  mockConnected = false;
  await screen.rerender(ui());
  mockConnected = true;
  await screen.rerender(ui());
  await wait(11_000);
  expect(playing()).toBeUndefined();
});

test("a read from before a reconnect that fails late takes nothing away", async () => {
  let fail: (error: Error) => void = () => {};
  mockGetSessions.mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  await render(ui());
  mockConnected = false;
  await screen.rerender(ui());
  mockGetSessions.mockResolvedValue({ data: [tv("film")] });
  mockConnected = true;
  await screen.rerender(ui());
  await wait(0);
  expect(playing()).toBe("film");
  await act(async () => fail(new Error("offline")));
  await wait(20_000);
  expect(playing()).toBe("film");
});

test("the chosen TV counts only while its app is open", async () => {
  await render(ui());
  store.set(chosenDeviceIdAtom, "shield");
  expect(store.get(chosenDeviceAtom)).toBeNull();
  await report(tv(null));
  expect(store.get(chosenDeviceAtom)?.sessionId).toBe("tv");
  await report();
  expect(store.get(chosenDeviceAtom)).toBeNull();
});

test("a TV chosen long ago is let go, also by a phone that slept", async () => {
  const listeners = new Set<(state: string) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  }) as never);
  const tell = (state: string) =>
    act(async () => {
      AppState.currentState = state as typeof AppState.currentState;
      for (const listener of [...listeners]) listener(state);
    });
  const view = await render(ui());
  // Asleep: the connection closes, and an overdue timer runs before the news of waking.
  const sleep = async (minutes: number) => {
    await tell("background");
    mockConnected = false;
    await view.rerender(ui());
    await wait(minutes * 60_000);
    await tell("active");
    mockConnected = true;
    await view.rerender(ui());
  };
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  await sleep(30);
  expect(store.get(chosenDeviceIdAtom)).toBe("shield");
  await sleep(31);
  expect(store.get(chosenDeviceIdAtom)).toBeNull();

  // A film that ended while the phone slept is no use of it.
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  await report(tv("film"));
  await sleep(10 * 60);
  expect(store.get(chosenDeviceIdAtom)).toBeNull();
  // Still playing when the phone wakes.
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  mockGetSessions.mockResolvedValue({ data: [tv("film")] });
  await sleep(2 * 60);
  expect(store.get(chosenDeviceIdAtom)).toBe("shield");
  // One that starts there later is somebody's own, also as the first news.
  await report(tv(null));
  await wait(61 * 60_000);
  expect(store.get(chosenDeviceIdAtom)).toBeNull();
  await report(tv("theirs"));
  expect(store.get(chosenDeviceIdAtom)).toBeNull();
  // Nor does what plays on another device keep the choice.
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  await report();
  const tablet = { ...tv("other"), Id: "tablet", DeviceId: "tablet" };
  for (let minutes = 0; minutes < 60; minutes += 30) {
    await report(tablet);
    await wait(30 * 60_000);
  }
  expect(store.get(chosenDeviceIdAtom)).toBeNull();
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  // Picked by hand, this phone stays picked.
  await act(async () => store.set(chosenDeviceIdAtom, null));
  await report(tv("film"));
  expect(store.get(chosenDeviceIdAtom)).toBeNull();

  // What plays there keeps it.
  await act(async () => store.set(chosenDeviceIdAtom, "shield"));
  await report(tv("film"));
  for (let minutes = 0; minutes < 180; minutes += 30) {
    await wait(30 * 60_000);
    await report(tv("film"));
  }
  expect(store.get(chosenDeviceIdAtom)).toBe("shield");
  await report();
  await wait(60 * 60_000);
  expect(store.get(chosenDeviceIdAtom)).toBeNull();
});
