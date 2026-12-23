import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, render } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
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
