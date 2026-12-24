import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { AppState } from "react-native";
import { toast } from "sonner-native";
import { knownTvsAtom, networkTvsAtom } from "@/features/tvLink/closedTvs";
import type { SegmentBuckets } from "@/utils/segments";
import { RemoteBar } from "./RemoteBar";
import { RemoteSheet } from "./RemoteSheet";
import { remoteSnapshotAtom, stoppedSessionAtom } from "./remoteAtoms";
import type { RemoteSession } from "./remoteState";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "react-native-gesture-handler",
  () => jest.requireActual("@/test-utils/gestureHandler").gestureHandlerModule,
);
jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));
jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ basePath: "http://server" }, { Id: "me" }),
);
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: { rewindSkipTime: 10, forwardSkipTime: 30 },
  }),
}));
const mockConnectRemote = jest.fn();
jest.mock("@/features/tvLink/connect", () => ({
  connectRemote: (...args: unknown[]) => mockConnectRemote(...args),
}));
jest.mock("./RemotePoster", () => ({ RemotePoster: () => null }));
let mockNeighbours = { previous: true, next: true };
jest.mock("./useNeighbours", () => ({ useNeighbours: () => mockNeighbours }));
const second = 10_000_000;
let mockSegments: Partial<SegmentBuckets> | undefined;
jest.mock("@/utils/segments", () => ({
  ...jest.requireActual("@/utils/segments"),
  useSegments: () => ({ data: mockSegments }),
}));
const mockShow = jest.fn();
const mockHide = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({
    showModal: mockShow,
    hideModal: mockHide,
    afterModalClosed: (run: () => void) => run(),
  }),
}));
const mockPlayHere = jest.fn();
jest.mock("@/hooks/usePlayMedia", () => ({ usePlayMedia: () => mockPlayHere }));
const mockPlaystate = jest.fn();
const mockCommand = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api/session-api", () => ({
  getSessionApi: () => ({
    sendPlaystateCommand: mockPlaystate,
    sendFullGeneralCommand: mockCommand,
  }),
}));

const session = (change: Partial<SessionInfoDto> = {}): RemoteSession => ({
  Client: "Adafin",
  DeviceId: "shield",
  DeviceName: "Shield",
  SupportedCommands: ["SetAudioStreamIndex", "SetSubtitleStreamIndex"],
  PlayState: {
    IsPaused: false,
    CanSeek: true,
    PositionTicks: 100 * second,
    AudioStreamIndex: 1,
  },
  ...change,
  Id: change.Id ?? "tv",
  NowPlayingItem: {
    Id: "episode",
    Type: "Episode",
    SeriesName: "The Show",
    Name: "Pilot",
    RunTimeTicks: 1000 * second,
    MediaStreams: [
      { Index: 1, Type: "Audio", Language: "eng", DisplayTitle: "English" },
      { Index: 2, Type: "Audio", Language: "dan", DisplayTitle: "Danish" },
      { Index: 3, Type: "Subtitle", Language: "eng", DisplayTitle: "English" },
    ],
    ...change.NowPlayingItem,
  },
});

let store: ReturnType<typeof createStore>;
const show = (ui: React.ReactElement, playing: RemoteSession = session()) => {
  store.set(remoteSnapshotAtom, { session: playing, at: Date.now() });
  return render(<Provider store={store}>{ui}</Provider>);
};
const press = (label: string | RegExp) =>
  fireEvent.press(screen.getByLabelText(label));
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const commands = () =>
  mockPlaystate.mock.calls.map(([{ command, seekPositionTicks }]) =>
    seekPositionTicks === undefined
      ? command
      : [command, Math.round(seekPositionTicks / second)],
  );

beforeEach(() => {
  jest.useFakeTimers();
  store = createStore();
  mockNeighbours = { previous: true, next: true };
  mockSegments = undefined;
  for (const mock of [mockShow, mockHide]) mock.mockClear();
  for (const mock of [mockPlaystate, mockCommand])
    mock.mockReset().mockResolvedValue(undefined);
  mockConnectRemote.mockReset();
});
afterEach(() => jest.useRealTimers());

describe("the bar", () => {
  test("is not there while nothing plays", async () => {
    await render(
      <Provider store={store}>
        <RemoteBar />
      </Provider>,
    );
    expect(screen.toJSON()).toBeNull();
  });

  test("pauses at once and opens the remote", async () => {
    await show(<RemoteBar />);
    await press("player.pause");
    expect(commands()).toEqual(["Pause"]);
    // Before the TV has said a thing.
    await press("player.play");
    expect(commands()).toEqual(["Pause", "Unpause"]);
    await press(/^The Show/);
    expect(mockShow).toHaveBeenCalledTimes(1);
  });
});

describe("the remote", () => {
  test("brings the video to this phone from the same moment", async () => {
    await show(<RemoteSheet />);
    await fireEvent.press(screen.getByText("play_on.continue_here"));
    expect(commands()).toEqual(["Stop"]);
    expect(mockPlayHere).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: "episode",
        playbackPositionTicks: 100 * second,
        audioIndex: 1,
        subtitleIndex: -1,
      }),
      // Not back to the TV it was chosen on.
      expect.objectContaining({ here: true }),
    );
  });

  test("quick skips are one seek", async () => {
    await show(<RemoteSheet />);
    expect(
      screen.getByText("1:40", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByText("-15:00", { includeHiddenElements: true }),
    ).toBeTruthy();
    await press("player.skip_forward");
    await press("player.skip_forward");
    await press("player.skip_back");
    expect(commands()).toEqual([]);
    await wait(400);
    expect(commands()).toEqual([["Seek", 150]]);
  });

  test("changes episode, and drops a skip that was on its way", async () => {
    await show(<RemoteSheet />);
    await press("player.skip_forward");
    await press("player.next_episode");
    await press("player.previous_episode");
    await wait(400);
    expect(commands()).toEqual(["NextTrack", "PreviousTrack"]);
  });

  test("offers no episode after the last one", async () => {
    mockNeighbours = { previous: true, next: false };
    await show(<RemoteSheet />);
    await press("player.next_episode");
    expect(commands()).toEqual([]);
  });

  describe("skips what the TV would skip", () => {
    const part = (startTime: number, endTime: number) => [
      { startTime, endTime, text: "" },
    ];
    const at = (seconds: number) =>
      session({
        PlayState: { CanSeek: true, PositionTicks: seconds * second },
      });
    const skip = (label: string) =>
      fireEvent.press(screen.getByText(`player.${label}`));

    test("the intro, only while it plays", async () => {
      mockSegments = { introSegments: part(105, 160) };
      await show(<RemoteSheet />);
      expect(screen.queryByText("player.skip_intro")).toBeNull();
      await wait(6000);
      await skip("skip_intro");
      expect(screen.queryByText("player.skip_intro")).toBeNull();
      await wait(400);
      expect(commands()).toEqual([["Seek", 160]]);
    });

    test("credits that run to the end bring the next episode", async () => {
      mockSegments = { creditSegments: part(900, 1000) };
      await show(<RemoteSheet />, at(910));
      expect(screen.queryByText("player.skip_credits")).toBeNull();
      await skip("next_episode");
      expect(commands()).toEqual(["NextTrack"]);
    });

    test("credits with a scene after them are skipped", async () => {
      mockSegments = { creditSegments: part(900, 950) };
      await show(<RemoteSheet />, at(910));
      await skip("skip_credits");
      await wait(400);
      expect(commands()).toEqual([["Seek", 950]]);
    });

    test("the last episode's credits are only skipped", async () => {
      mockNeighbours = { previous: true, next: false };
      mockSegments = { creditSegments: part(900, 1000) };
      await show(<RemoteSheet />, at(910));
      expect(screen.queryByText("player.next_episode")).toBeNull();
      expect(screen.getByText("player.skip_credits")).toBeTruthy();
    });

    test("the last moments offer the next episode without credits marked", async () => {
      await show(<RemoteSheet />, at(995));
      expect(screen.getByText("player.next_episode")).toBeTruthy();
    });
  });

  test("steps the TV's volume, and goes on while held", async () => {
    await show(
      <RemoteSheet />,
      session({
        SupportedCommands: [
          "SetAudioStreamIndex",
          "SetSubtitleStreamIndex",
          "VolumeUp",
          "VolumeDown",
        ],
      }),
    );
    await press("remote.volume_up");
    // Held for half a second it counts as held, and then steps on.
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .longPress(screen.getByLabelText("remote.volume_down"), {
        duration: 1100,
      });
    await wait(600);
    expect(
      mockCommand.mock.calls.map(([{ generalCommand }]) => generalCommand.Name),
    ).toEqual(["VolumeUp", "VolumeDown", "VolumeDown", "VolumeDown"]);
  });

  test("a held volume button stops at the first step that fails", async () => {
    mockCommand.mockRejectedValue(new Error("offline"));
    await show(<RemoteSheet />, session({ SupportedCommands: ["VolumeUp"] }));
    await userEvent
      .setup({
        advanceTimers: async (ms) => {
          await jest.advanceTimersByTimeAsync(ms);
        },
      })
      .longPress(screen.getByLabelText("remote.volume_up"), {
        duration: 2000,
      });
    expect(mockCommand.mock.calls.length).toBeLessThanOrEqual(2);
  });

  describe("on a TV this phone opened Adafin on", () => {
    const remote = (over = {}) => ({
      awake: true,
      isOpen: () => true,
      press: jest.fn(),
      openLink: jest.fn(),
      volume: () => null,
      close: jest.fn(),
      ...over,
    });
    let listen: jest.SpyInstance;
    beforeEach(() => {
      listen = jest
        .spyOn(AppState, "addEventListener")
        .mockReset()
        .mockReturnValue({ remove: jest.fn() } as never);
      store.set(knownTvsAtom, [
        { userId: "me", deviceId: "shield", name: "SHIELD", networkId: "a" },
      ]);
      store.set(networkTvsAtom, [{ id: "a", name: "SHIELD" }]);
    });

    test("presses its own volume keys, whatever Adafin there can do", async () => {
      const tv = remote();
      mockConnectRemote.mockResolvedValue(tv);
      const view = await show(<RemoteSheet />);
      await press("remote.volume_up");
      await press("remote.volume_down");
      expect(tv.press.mock.calls).toEqual([[24], [25]]);
      expect(mockConnectRemote).toHaveBeenCalledTimes(1);
      expect(mockCommand).not.toHaveBeenCalled();
      await view.unmount();
      await wait(0);
      expect(tv.close).toHaveBeenCalled();
    });

    /** A TV that answers when told to. */
    const slowTv = () => {
      const answers: {
        take: (tv: ReturnType<typeof remote>) => void;
        refuse: () => void;
        hangUp: () => void;
      }[] = [];
      mockConnectRemote.mockImplementation(
        (_tvId: string, hangUp: () => void) =>
          new Promise((resolve, reject) => {
            const refuse = () => reject(new Error("unpaired"));
            answers.push({ take: resolve, refuse, hangUp });
          }),
      );
      return answers;
    };
    const hold = async (label: string, ms: number) => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.longPress(screen.getByLabelText(label), { duration: ms });
    };
    const volumeSession = () =>
      session({ SupportedCommands: ["VolumeUp", "VolumeDown"] });

    test("connects again by itself when the TV hangs up", async () => {
      const answers = slowTv();
      await show(<RemoteSheet />);
      answers[0].take(remote());
      await wait(0);
      await wait(6000);
      answers[0].hangUp();
      const back = remote();
      answers[1].take(back);
      await wait(0);
      await press("remote.volume_up");
      expect(back.press).toHaveBeenCalledTimes(1);
      expect(mockConnectRemote).toHaveBeenCalledTimes(2);
    });

    test("leaves a TV that hangs up at once alone for a while", async () => {
      const answers = slowTv();
      await show(<RemoteSheet />);
      answers[0].take(remote());
      await wait(100);
      await act(async () => answers[0].hangUp());
      expect(screen.queryByLabelText("remote.volume_up")).toBeNull();
      await wait(29_000);
      expect(mockConnectRemote).toHaveBeenCalledTimes(1);
      await wait(1_000);
      expect(mockConnectRemote).toHaveBeenCalledTimes(2);
    });

    test("a button held while it connects doesn't land all at once", async () => {
      const answers = slowTv();
      const tv = remote();
      await show(<RemoteSheet />);
      await hold("remote.volume_up", 900);
      answers[0].take(tv);
      await wait(0);
      expect(tv.press).toHaveBeenCalledTimes(1);
    });

    test("a press isn't sent long after", async () => {
      const answers = slowTv();
      const tv = remote();
      await show(<RemoteSheet />);
      await press("remote.volume_up");
      await wait(1500);
      expect(toast.error).toHaveBeenCalledWith("remote.failed");
      answers[0].take(tv);
      await wait(0);
      expect(tv.press).not.toHaveBeenCalled();
    });

    test("closes one that opens after the remote closed, and opens no other", async () => {
      const answers = slowTv();
      const tv = remote();
      const view = await show(<RemoteSheet />, volumeSession());
      await press("remote.volume_up");
      await view.unmount();
      answers[0].take(tv);
      await wait(60_000);
      expect(tv.close).toHaveBeenCalled();
      expect(tv.press).not.toHaveBeenCalled();
      expect(mockCommand).not.toHaveBeenCalled();
      expect(mockConnectRemote).toHaveBeenCalledTimes(1);
    });

    test("lets go of the TV while the phone sleeps", async () => {
      const [asleep, awake] = [remote(), remote()];
      mockConnectRemote
        .mockResolvedValueOnce(asleep)
        .mockResolvedValueOnce(awake);
      await show(<RemoteSheet />);
      await wait(0);
      const change = (state: "background" | "active") =>
        act(async () => {
          for (const [, listener] of listen.mock.calls) listener(state);
        });
      await change("background");
      expect(asleep.close).toHaveBeenCalled();
      await change("active");
      await press("remote.volume_up");
      expect(asleep.press).not.toHaveBeenCalled();
      expect(awake.press).toHaveBeenCalledTimes(1);
    });

    test("asks Adafin there when the TV doesn't take the phone", async () => {
      mockConnectRemote.mockRejectedValue(new Error("unpaired"));
      await show(<RemoteSheet />, volumeSession());
      await wait(0);
      await press("remote.volume_up");
      await press("remote.volume_up");
      await wait(0);
      expect(mockCommand).toHaveBeenCalledTimes(2);
      expect(mockConnectRemote).toHaveBeenCalledTimes(1);
    });

    test("has no dead buttons when neither way works", async () => {
      mockConnectRemote.mockRejectedValue(new Error("unpaired"));
      await show(<RemoteSheet />);
      await wait(0);
      expect(screen.queryByLabelText("remote.volume_up")).toBeNull();
    });
  });

  test("has no volume where the TV can't change it", async () => {
    await show(<RemoteSheet />);
    expect(screen.queryByLabelText("remote.volume_up")).toBeNull();
  });

  test("changes subtitles and audio", async () => {
    await show(<RemoteSheet />);
    await press("player.menu.subtitles: player.subtitles_off");
    await fireEvent.press(screen.getByText("English"));
    expect(mockCommand).toHaveBeenLastCalledWith({
      sessionId: "tv",
      generalCommand: {
        Name: "SetSubtitleStreamIndex",
        Arguments: { Index: "3" },
      },
    });
    // Back on the controls, which show the pick already.
    await press("player.menu.subtitles: English");
    await fireEvent.press(screen.getByText("player.subtitles_off"));
    expect(mockCommand.mock.lastCall[0].generalCommand.Arguments.Index).toBe(
      "-1",
    );
    await press(/^player.menu.audio/);
    await fireEvent.press(screen.getByText("Danish"));
    expect(mockCommand.mock.lastCall[0].generalCommand).toEqual({
      Name: "SetAudioStreamIndex",
      Arguments: { Index: "2" },
    });
  });

  test("a film has no episodes to change", async () => {
    await show(
      <RemoteSheet />,
      session({ NowPlayingItem: { Type: "Movie", SeriesName: undefined } }),
    );
    expect(screen.queryByLabelText("player.next_episode")).toBeNull();
    expect(screen.getByLabelText("player.skip_forward")).toBeTruthy();
  });

  test("a TV app that is too old gets the buttons it answers, and a word why", async () => {
    await show(<RemoteSheet />, session({ SupportedCommands: [] }));
    expect(screen.getByText("remote.needs_update")).toBeTruthy();
    expect(screen.queryByLabelText("player.skip_forward")).toBeNull();
    expect(screen.queryByLabelText("player.next_episode")).toBeNull();
    await press("player.pause");
    expect(commands()).toEqual(["Pause"]);
  });

  test("stops the TV and goes", async () => {
    await show(<RemoteSheet />);
    await fireEvent.press(screen.getByText("remote.stop"));
    expect(commands()).toEqual(["Stop"]);
    expect(store.get(stoppedSessionAtom)?.id).toBe("tv");
    expect(mockHide).toHaveBeenCalled();
  });

  test("a press that didn't arrive says so and is taken back", async () => {
    const error = jest.spyOn(toast, "error");
    mockPlaystate.mockRejectedValue(new Error("gone"));
    await show(<RemoteSheet />);
    await press("player.pause");
    await wait(0);
    expect(error).toHaveBeenCalledWith("remote.failed");
    expect(screen.getByLabelText("player.pause")).toBeTruthy();
  });

  test("a skip isn't sent to another device that is shown by then", async () => {
    await show(<RemoteSheet />);
    await press("player.skip_forward");
    await act(async () =>
      store.set(remoteSnapshotAtom, {
        session: session({ Id: "bedroom" }),
        at: Date.now(),
      }),
    );
    await wait(400);
    expect(commands()).toEqual([]);
  });

  test("a stop that didn't arrive brings the remote back", async () => {
    mockPlaystate.mockRejectedValue(new Error("gone"));
    await show(<RemoteSheet />);
    await fireEvent.press(screen.getByText("remote.stop"));
    await wait(0);
    expect(store.get(stoppedSessionAtom)).toBeNull();
    expect(store.get(remoteSnapshotAtom)?.session.Id).toBe("tv");
  });
});
