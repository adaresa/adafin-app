import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { toast } from "sonner-native";
import { PlayInRemoteSessionSheet } from "./PlayInRemoteSession";

jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));

const mockHide = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ hideModal: mockHide, showModal: jest.fn() }),
}));

jest.mock("@/providers/JellyfinProvider", () => ({
  apiAtom: jest
    .requireActual("jotai")
    .atom({ deviceInfo: { id: "this-phone" } }),
}));

let mockSessions: Record<string, unknown> = {};
jest.mock("@/hooks/useSessions", () => ({
  useAllSessions: () => mockSessions,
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

const open = () =>
  render(<PlayInRemoteSessionSheet item={{ Id: "film", Name: "Charade" }} />);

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
  jest.spyOn(console, "error").mockImplementation(() => {});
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
