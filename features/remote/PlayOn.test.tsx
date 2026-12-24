import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren, ReactElement } from "react";
import { AppState } from "react-native";
import { knownTvsAtom, networkTvsAtom } from "@/features/tvLink/closedTvs";
import {
  type CastDoubleState,
  createCastDoubleState,
  setCastSession,
} from "@/test-utils/cast";
import { store as appStore } from "@/utils/store";
import { LeftVideoBar } from "./LeftVideoBar";
import { enterLocalPlayback } from "./localPlayback";
import { PlayOnButton } from "./PlayOnButton";
import { PlayOnSheet } from "./PlayOnSheet";
import {
  chosenDeviceIdAtom,
  leftVideoAtom,
  leftVideoShownAtom,
  playDevicesAtom,
  startingAtom,
} from "./playDevices";
import {
  remoteSnapshotAtom,
  sentToSessionAtom,
  sessionsLiveAtom,
} from "./remoteAtoms";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "react-native-gesture-handler",
  () => jest.requireActual("@/test-utils/gestureHandler").gestureHandlerModule,
);
let mockCast: CastDoubleState = createCastDoubleState();
jest.mock("@/modules/mpv-player/src/cast/CastModule", () => ({
  __esModule: true,
  CastNative: require("@/test-utils/cast").castDoubleModule(() => mockCast),
}));
jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));
jest.mock("@/components/common/HeaderIcon", () => ({ HeaderIcon: () => null }));
jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ basePath: "http://server" }, { Id: "me" }),
);
jest.mock("@/utils/log", () => ({ writeErrorLog: jest.fn() }));
jest.mock("./RemotePoster", () => ({ RemotePoster: () => null }));
const mockShow = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ showModal: mockShow, hideModal: jest.fn() }),
}));
const mockPlay = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api/session-api", () => ({
  getSessionApi: () => ({ play: mockPlay }),
}));

const shield = {
  sessionId: "tv",
  deviceId: "shield",
  name: "SHIELD",
  adafin: true,
};
const video = {
  item: { Id: "film", Name: "Charade", RunTimeTicks: 1000 },
  positionTicks: 400,
  audioIndex: 1,
  subtitleIndex: 3,
};

/** The TV plays it. */
const onTv = {
  session: { Id: "tv", NowPlayingItem: { Id: "film" } },
  at: 0,
};

let store: ReturnType<typeof createStore>;
const show = (ui: ReactElement) =>
  render(<Provider store={store}>{ui}</Provider>);
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  AppState.currentState = "active";
  store = createStore();
  store.set(playDevicesAtom, [shield]);
  mockCast = createCastDoubleState();
  mockCast.castState = "noDevicesAvailable";
  setCastSession(mockCast, null);
  mockShow.mockClear();
  mockPlay.mockReset().mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

describe("the button", () => {
  test("is there for a TV with the app open, without a Chromecast", async () => {
    await show(<PlayOnButton />);
    await fireEvent.press(screen.getByLabelText("accessibility.cast_button"));
    expect(mockShow).toHaveBeenCalledTimes(1);
    await act(async () => store.set(playDevicesAtom, []));
    expect(screen.queryByLabelText("accessibility.cast_button")).toBeNull();
  });

  test("names the chosen TV", async () => {
    store.set(chosenDeviceIdAtom, "shield");
    await show(<PlayOnButton />);
    expect(
      screen.getByLabelText("accessibility.cast_button").props
        .accessibilityValue,
    ).toEqual({ text: "SHIELD" });
  });
});

describe("the list", () => {
  test("offers a TV where Adafin is closed, in place of its Chromecast", async () => {
    store.set(playDevicesAtom, []);
    store.set(knownTvsAtom, [
      { userId: "me", deviceId: "shield", name: "SHIELD" },
    ]);
    store.set(networkTvsAtom, [{ id: "a", name: "SHIELD" }]);
    mockCast.devices = [
      { deviceId: "cast", friendlyName: "SHIELD", videoOut: true },
    ] as typeof mockCast.devices;
    await show(<PlayOnButton />);
    await fireEvent.press(screen.getByLabelText("accessibility.cast_button"));
    await screen.unmount();
    mockShow.mockClear();
    await show(<PlayOnSheet />);
    expect(screen.queryByText("Chromecast")).toBeNull();
    expect(screen.queryByText("home.sessions.no_other_devices")).toBeNull();
    await fireEvent.press(screen.getByText("play_on.opens"));
    expect(mockShow).toHaveBeenCalledTimes(1);
    expect(store.get(chosenDeviceIdAtom)).toBeNull();
  });

  test("hands a pick for one video over, without this phone in the list", async () => {
    const onPick = jest.fn();
    await show(<PlayOnSheet onPick={onPick} />);
    expect(screen.queryByText("play_on.this_device")).toBeNull();
    await fireEvent.press(screen.getByText("SHIELD"));
    expect(onPick).toHaveBeenCalledWith({ kind: "open", device: shield });
    expect(store.get(chosenDeviceIdAtom)).toBeNull();
  });

  test("chooses a TV, and this phone again", async () => {
    await show(<PlayOnSheet />);
    await fireEvent.press(screen.getByText("SHIELD"));
    expect(store.get(chosenDeviceIdAtom)).toBe("shield");
    // Nothing plays here: nothing starts there.
    expect(mockPlay).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("play_on.this_device"));
    expect(store.get(chosenDeviceIdAtom)).toBeNull();
  });

  test("moves what plays here, and closes it only once it got there", async () => {
    const close = jest.fn();
    const leave = enterLocalPlayback({ read: () => video, close });
    mockPlay.mockRejectedValueOnce(new Error("gone"));
    await show(<PlayOnSheet />);
    await fireEvent.press(screen.getByText("SHIELD"));
    await wait(0);
    expect(close).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("SHIELD"));
    await wait(0);
    expect(mockPlay).toHaveBeenLastCalledWith({
      sessionId: "tv",
      itemIds: ["film"],
      playCommand: "PlayNow",
      startPositionTicks: 400,
      audioStreamIndex: 1,
      subtitleStreamIndex: 3,
    });
    expect(close).toHaveBeenCalledTimes(1);
    leave();
  });

  test("this phone lets a Chromecast go too", async () => {
    mockCast.castState = "connected";
    setCastSession(mockCast, "Bedroom");
    store.set(chosenDeviceIdAtom, "shield");
    await show(<PlayOnSheet />);
    await fireEvent.press(screen.getByText("play_on.this_device"));
    expect(mockCast.disconnectCalls).toEqual([true]);
  });

  test("marks the Chromecast in use, and choosing a TV lets it go", async () => {
    const device = {
      deviceId: "bedroom",
      friendlyName: "Bedroom",
      modelName: null,
      videoOut: true,
    };
    mockCast.devices = [device];
    mockCast.castState = "connected";
    setCastSession(mockCast, "cast", device);
    await show(<PlayOnSheet />);
    const selected = (name: RegExp) =>
      screen.getByRole("radio", { name }).props.accessibilityState.checked;
    expect(selected(/Bedroom/)).toBe(true);
    expect(selected(/play_on.this_device/)).toBe(false);
    // Its own controls, not a second connection.
    await fireEvent.press(screen.getByText("Bedroom"));
    expect(mockCast.connectRequests).toEqual([]);
    await fireEvent.press(screen.getByText("SHIELD"));
    expect(mockCast.disconnectCalls).toEqual([true]);
    expect(store.get(chosenDeviceIdAtom)).toBe("shield");
  });

  test("has one line for a TV that is a Chromecast too", async () => {
    const receiver = (friendlyName: string, videoOut = true) => ({
      deviceId: friendlyName,
      friendlyName,
      modelName: null,
      videoOut,
    });
    mockCast.devices = [
      receiver("SHIELD"),
      receiver("Bedroom"),
      receiver("Kitchen speaker", false),
    ];
    await show(<PlayOnSheet />);
    expect(screen.getAllByText("SHIELD")).toHaveLength(1);
    expect(screen.getByText("Bedroom")).toBeTruthy();
    expect(screen.queryByText("Kitchen speaker")).toBeNull();
  });
});

describe("a video just closed here", () => {
  const offer = () => screen.queryByLabelText(/play_on.continue/);

  test("goes on on the TV with one tap", async () => {
    store.set(leftVideoAtom, { ...video, at: Date.now() });
    await show(<LeftVideoBar />);
    expect(store.get(leftVideoShownAtom)).toBe(true);
    await fireEvent.press(screen.getByLabelText(/play_on.continue/));
    await wait(0);
    expect(mockPlay).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "tv", startPositionTicks: 400 }),
    );
    expect(store.get(sentToSessionAtom)).toBe("tv");
    expect(offer()).toBeNull();
    // Its bar stays until the TV's own takes over.
    expect(screen.getByText("remote.starting_on")).toBeTruthy();
    expect(store.get(leftVideoShownAtom)).toBe(true);
    await act(async () => store.set(remoteSnapshotAtom, onTv));
    expect(screen.queryByText("remote.starting_on")).toBeNull();
    expect(store.get(startingAtom)).toBeNull();
    // And so does what plays next.
    expect(store.get(chosenDeviceIdAtom)).toBe("shield");
  });

  test("is sent once, however quick the taps", async () => {
    store.set(leftVideoAtom, { ...video, at: Date.now() });
    await show(<LeftVideoBar />);
    const bar = screen.getByLabelText(/play_on.continue/);
    await act(async () => {
      bar.props.onClick?.({ stopPropagation: () => {} });
      bar.props.onClick?.({ stopPropagation: () => {} });
    });
    await wait(0);
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });

  test("comes back when the TV app was closed just then", async () => {
    store = appStore;
    enterLocalPlayback({ read: () => null, close: () => {} })();
    store.set(playDevicesAtom, [shield]);
    store.set(leftVideoAtom, { ...video, at: Date.now() });
    await show(<LeftVideoBar />);
    await fireEvent.press(screen.getByLabelText(/play_on.continue/));
    await wait(0);
    expect(offer()).toBeNull();
    store.set(sessionsLiveAtom, true);
    await wait(31_000);
    expect(offer()).toBeTruthy();
    expect(screen.queryByText("remote.starting_on")).toBeNull();
    await act(async () => store.set(leftVideoAtom, null));
  });

  test("a video closed on the TV soon after it began did start", async () => {
    await show(<LeftVideoBar />);
    store.set(sessionsLiveAtom, true);
    await act(async () =>
      store.set(leftVideoAtom, { ...video, at: Date.now() }),
    );
    await fireEvent.press(screen.getByLabelText(/play_on.continue/));
    await wait(5000);
    await act(async () => store.set(remoteSnapshotAtom, onTv));
    await wait(5000);
    await act(async () => store.set(remoteSnapshotAtom, null));
    await wait(30_000);
    expect(store.get(chosenDeviceIdAtom)).toBe("shield");
    expect(offer()).toBeNull();
  });

  test("a second Play gets its own time to start", async () => {
    store.set(sessionsLiveAtom, true);
    await show(<LeftVideoBar />);
    const again = async () => {
      await act(async () =>
        store.set(leftVideoAtom, { ...video, at: Date.now() }),
      );
      await act(async () => store.set(startingAtom, null));
      await fireEvent.press(screen.getByLabelText(/play_on.continue/));
    };
    await again();
    await wait(25_000);
    await again();
    await wait(10_000);
    expect(store.get(chosenDeviceIdAtom)).toBe("shield");
    await wait(21_000);
    expect(store.get(chosenDeviceIdAtom)).toBeNull();
  });

  test("is offered for a minute", async () => {
    store.set(leftVideoAtom, { ...video, at: Date.now() });
    await show(<LeftVideoBar />);
    await wait(59_000);
    expect(offer()).toBeTruthy();
    await wait(2000);
    expect(offer()).toBeNull();
    expect(store.get(leftVideoShownAtom)).toBe(false);
  });

  test("is offered to a TV app opened some minutes later, not an hour", async () => {
    store.set(playDevicesAtom, []);
    store.set(leftVideoAtom, { ...video, at: Date.now() });
    await show(<LeftVideoBar />);
    expect(offer()).toBeNull();
    await wait(5 * 60_000);
    await act(async () => store.set(playDevicesAtom, [shield]));
    expect(offer()).toBeTruthy();

    await act(async () => store.set(playDevicesAtom, []));
    await wait(60 * 60_000);
    await act(async () => store.set(playDevicesAtom, [shield]));
    expect(offer()).toBeNull();
  });
});
