import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, renderHook } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren, ReactElement } from "react";
import { toast } from "sonner-native";
import { knownTvsAtom, networkTvsAtom } from "@/features/tvLink/closedTvs";
import { NO_REMOTE_TARGET } from "@/modules/mpv-player/src/cast/Cast.types";
import {
  type CastDoubleState,
  castDoubleDevice,
  createCastDoubleState,
  emitCastEvent,
  emitRemoteTarget,
  setCastSession,
} from "@/test-utils/cast";
import { dropCastWait } from "./castWait";
import {
  chosenDeviceAtom,
  chosenDeviceIdAtom,
  type PlayDevice,
  playDevicesAtom,
  startingAtom,
} from "./playDevices";
import type { PlayTarget } from "./playTargets";
import { usePlayElsewhere } from "./usePlayElsewhere";

let mockCast: CastDoubleState = createCastDoubleState();
jest.mock("@/modules/mpv-player/src/cast/CastModule", () => ({
  __esModule: true,
  CastNative: require("@/test-utils/cast").castDoubleModule(() => mockCast),
}));
jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ basePath: "http://server" }, { Id: "me" }),
);
const mockShow = jest.fn();
const mockHide = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ showModal: mockShow, hideModal: mockHide }),
}));
let mockInGroup = false;
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ enabled: mockInGroup }),
}));
// The sheets have tests of their own: here only what they are given.
jest.mock("./PlayOnSheet", () => ({ PlayOnSheet: () => null }));
jest.mock("@/features/tvLink/OpenTvSheet", () => ({ OpenTvSheet: () => null }));

const film: BaseItemDto = { Id: "film", Type: "Movie" };
const shield: PlayDevice = {
  sessionId: "tv",
  deviceId: "shield",
  name: "SHIELD",
  adafin: true,
};
const bedroom: PlayDevice = {
  sessionId: "tv2",
  deviceId: "bedroom",
  name: "Bedroom",
  adafin: true,
};

let store: ReturnType<typeof createStore>;
const play = jest.fn();
const menu = async () => {
  const { result, unmount } = await renderHook(() => usePlayElsewhere(play), {
    wrapper: ({ children }: PropsWithChildren) => (
      <Provider store={store}>{children}</Provider>
    ),
  });
  return { entry: () => result.current(film), unmount };
};
const shownSheet = <P,>() =>
  (mockShow.mock.lastCall as [ReactElement<P>])[0].props;

beforeEach(() => {
  jest.useFakeTimers();
  store = createStore();
  mockCast = createCastDoubleState();
  mockCast.devices = [];
  setCastSession(mockCast, null);
  mockInGroup = false;
  for (const mock of [mockShow, mockHide, play]) mock.mockClear();
  jest.mocked(toast.error).mockClear();
});
afterEach(() => jest.useRealTimers());

test("offers nothing with nowhere to play, or in a group", async () => {
  expect((await menu()).entry()).toBeUndefined();
  store.set(playDevicesAtom, [shield]);
  mockInGroup = true;
  expect((await menu()).entry()).toBeUndefined();
});

test("plays on the one TV with Adafin open, whatever Chromecasts there are", async () => {
  mockCast.devices = [castDoubleDevice()];
  store.set(playDevicesAtom, [shield]);
  const { entry } = await menu();
  expect(entry()?.label).toBe("play_on.play_on");
  play.mockImplementationOnce(() =>
    expect(store.get(chosenDeviceAtom)).toEqual(shield),
  );
  await act(async () => entry()?.run());
  expect(play).toHaveBeenCalledWith(film);
  expect(mockShow).not.toHaveBeenCalled();
});

test("doesn't play on the phone when the TV went away meanwhile", async () => {
  store.set(playDevicesAtom, [bedroom, shield]);
  store.set(chosenDeviceIdAtom, "bedroom");
  const { entry } = await menu();
  store.set(chosenDeviceIdAtom, "shield");
  const open = entry();
  store.set(chosenDeviceIdAtom, "bedroom");
  store.set(playDevicesAtom, [bedroom]);
  await act(async () => open?.run());
  expect(play).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith("play_on.not_started");
  // The TV chosen before still is.
  expect(store.get(chosenDeviceAtom)).toEqual(bedroom);
});

test("opens Adafin on a TV where it's closed, then plays", async () => {
  store.set(knownTvsAtom, [
    { userId: "me", deviceId: "shield", name: "SHIELD" },
  ]);
  store.set(networkTvsAtom, [{ id: "a", name: "SHIELD" }]);
  const { entry } = await menu();
  await act(async () => entry()?.run());
  const { onOpened } = shownSheet<{ onOpened: (tv: PlayDevice) => void }>();
  expect(play).not.toHaveBeenCalled();
  store.set(playDevicesAtom, [shield]);
  await act(async () => onOpened(shield));
  expect(mockHide).toHaveBeenCalled();
  expect(play).toHaveBeenCalledWith(film);
});

test("has several TVs picked from the list", async () => {
  store.set(playDevicesAtom, [bedroom, shield]);
  const { entry } = await menu();
  expect(entry()?.label).toBe("play_on.move");
  await act(async () => entry()?.run());
  const { onPick } = shownSheet<{ onPick: (target: PlayTarget) => void }>();
  await act(async () => onPick({ kind: "open", device: bedroom }));
  expect(store.get(chosenDeviceAtom)).toEqual(bedroom);
  expect(play).toHaveBeenCalledWith(film);
});

test("names the TV chosen with the Cast button among several", async () => {
  store.set(playDevicesAtom, [bedroom, shield]);
  store.set(chosenDeviceIdAtom, "shield");
  const { entry } = await menu();
  expect(entry()?.label).toBe("play_on.play_on");
  await act(async () => entry()?.run());
  expect(store.get(chosenDeviceAtom)).toEqual(shield);
  expect(mockShow).not.toHaveBeenCalled();
});

describe("on the only Chromecast", () => {
  beforeEach(() => {
    mockCast.devices = [castDoubleDevice()];
  });

  test("plays once it is connected", async () => {
    const { entry } = await menu();
    await act(async () => entry()?.run());
    expect(mockCast.connectRequests).toEqual([castDoubleDevice().deviceId]);
    expect(play).not.toHaveBeenCalled();
    await act(async () => {
      setCastSession(mockCast, "s");
      emitCastEvent(
        mockCast,
        "onSessionEvent" as never,
        {
          event: "started",
        } as never,
      );
    });
    expect(play).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(toast.error).not.toHaveBeenCalled();
  });

  const connect = () =>
    act(async () => {
      setCastSession(mockCast, "s");
      emitCastEvent(
        mockCast,
        "onSessionEvent" as never,
        { event: "started" } as never,
      );
    });

  test("shows that it is starting", async () => {
    const { entry } = await menu();
    await act(async () => entry()?.run());
    expect(store.get(startingAtom)?.item).toBe(film);
    await connect();
    expect(store.get(startingAtom)).toBeNull();
  });

  test.each([
    ["a TV is chosen", () => store.set(chosenDeviceIdAtom, "shield")],
    ["something else plays, or the Cast list is used", dropCastWait],
  ])("doesn't start any more once %s", async (_what, change) => {
    const { entry } = await menu();
    await act(async () => entry()?.run());
    await act(async () => change());
    await connect();
    expect(play).not.toHaveBeenCalled();
    expect(store.get(startingAtom)).toBeNull();
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(toast.error).not.toHaveBeenCalled();
  });

  test("says at once that it was refused", async () => {
    const { entry } = await menu();
    await act(async () => entry()?.run());
    const { deviceId } = castDoubleDevice();
    await act(async () =>
      emitRemoteTarget(mockCast, {
        ...NO_REMOTE_TARGET,
        error: "refused",
        failedTarget: {
          kind: "cast",
          id: deviceId,
          name: "TV",
          capabilities: { volume: true },
        },
      }),
    );
    expect(toast.error).toHaveBeenCalledTimes(1);
    await connect();
    expect(play).not.toHaveBeenCalled();
  });

  test("says so when it never connects, and doesn't play later", async () => {
    const { entry } = await menu();
    await act(async () => entry()?.run());
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();
  });
});
