import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { toast } from "sonner-native";
import { sentToSessionAtom } from "@/features/remote/remoteAtoms";
import { PlayInRemoteSessionSheet } from "./PlayInRemoteSession";

jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));

const mockHide = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ hideModal: mockHide, showModal: jest.fn() }),
}));

jest.mock("@/providers/JellyfinProvider", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule(
      { deviceInfo: { id: "this-phone" } },
      { Id: "sam" },
    ),
);
jest.mock("@/utils/atoms/api", () =>
  jest.requireMock("@/providers/JellyfinProvider"),
);
jest.mock("@/utils/log", () => ({ writeErrorLog: jest.fn() }));
const mockNextUp = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getShowApi: () => ({ getNextUp: mockNextUp }),
}));

let mockSessions: Record<string, unknown> = {};
jest.mock("@/hooks/useSessions", () => ({
  useControllableSessions: () => mockSessions,
}));

const mockPlay = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api/session-api", () => ({
  getSessionApi: () => ({ play: mockPlay }),
}));

const tv = {
  Id: "tv",
  DeviceId: "tv-device",
  DeviceName: "Living room",
  UserName: "sam",
  Client: "Jellyfin Web",
  SupportsRemoteControl: true,
  NowPlayingItem: { SeriesName: "Severance", Name: "Hide and Seek" },
};
const empty = "home.sessions.no_other_devices";

beforeEach(() => {
  mockHide.mockClear();
  mockPlay.mockReset().mockResolvedValue(undefined);
  mockSessions = { sessions: [tv], isLoading: false, isError: false };
});

const open = async (item: BaseItemDto = { Id: "film", Name: "Charade" }) => {
  const store = createStore();
  const view = await render(
    <Provider store={store}>
      <PlayInRemoteSessionSheet item={item} />
    </Provider>,
  );
  return { ...view, store };
};

test("says who uses a device and what it plays, and plays there", async () => {
  const success = jest.spyOn(toast, "success");
  await open();
  expect(screen.getByText("sam · Jellyfin Web")).toBeTruthy();
  expect(screen.getByText(/Severance: Hide and Seek/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Living room"));
  expect(mockPlay).toHaveBeenCalledWith({
    sessionId: "tv",
    itemIds: ["film"],
    playCommand: "PlayNow",
  });
  expect(mockHide).toHaveBeenCalledTimes(1);
  expect(success).toHaveBeenCalledWith("home.sessions.sent_to");
});

test("leaves out this phone and devices that can't be told to play", async () => {
  mockSessions.sessions = [
    { ...tv, Id: "a", DeviceId: "this-phone", DeviceName: "Mine" },
    { ...tv, Id: "b", DeviceName: "Deaf", SupportsRemoteControl: false },
  ];
  await open();
  expect(screen.queryByText("Mine")).toBeNull();
  expect(screen.queryByText("Deaf")).toBeNull();
  expect(screen.getByText(empty)).toBeTruthy();
});

test("doesn't claim there are no devices while loading or after an error", async () => {
  mockSessions = { sessions: undefined, isLoading: true, isError: false };
  const view = await open();
  expect(screen.queryByText(empty)).toBeNull();
  await view.unmount();
  mockSessions = { sessions: undefined, isLoading: false, isError: true };
  await open();
  expect(screen.queryByText(empty)).toBeNull();
  expect(screen.getByText("common.something_went_wrong")).toBeTruthy();
});

test("says so when the device doesn't take it", async () => {
  const error = jest.spyOn(toast, "error");
  const success = jest.spyOn(toast, "success").mockClear();
  mockPlay.mockRejectedValue(new Error("gone"));
  await open();
  await act(async () => {
    await fireEvent.press(screen.getByText("Living room"));
  });
  expect(error).toHaveBeenCalledWith("common.something_went_wrong");
  expect(success).not.toHaveBeenCalled();
});

test("starts a show at its next episode, where it was left", async () => {
  mockNextUp.mockResolvedValue({
    data: {
      Items: [{ Id: "episode-4", UserData: { PlaybackPositionTicks: 900 } }],
    },
  });
  const { store } = await open({ Id: "show", Type: "Series" });
  await fireEvent.press(screen.getByText("Living room"));
  expect(mockNextUp).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "sam", seriesId: "show" }),
  );
  expect(mockPlay).toHaveBeenCalledWith({
    sessionId: "tv",
    itemIds: ["episode-4"],
    playCommand: "PlayNow",
    startPositionTicks: 900,
  });
  // The remote follows that device, even another person's.
  expect(store.get(sentToSessionAtom)).toBe("tv");
});

test("plays a show that is all watched from its start", async () => {
  mockNextUp.mockResolvedValue({ data: { Items: [] } });
  await open({ Id: "show", Type: "Series" });
  await fireEvent.press(screen.getByText("Living room"));
  expect(mockPlay).toHaveBeenCalledWith(
    expect.objectContaining({ itemIds: ["show"] }),
  );
});

test("names whose device it is only when that isn't clear", async () => {
  const mine = { ...tv, UserId: "sam", NowPlayingItem: undefined };
  mockSessions.sessions = [mine];
  const view = await open();
  expect(screen.getByText("Living room")).toBeTruthy();
  expect(screen.queryByText("sam · Jellyfin Web")).toBeNull();
  await view.unmount();

  mockSessions.sessions = [mine, { ...mine, Id: "app", Client: "Adafin" }];
  await open();
  expect(screen.getByText("sam · Jellyfin Web")).toBeTruthy();
  expect(screen.getByText("sam · Adafin")).toBeTruthy();
});
