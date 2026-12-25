import { act, renderHook } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { SUBTITLE_TIMING } from "@/constants/Playback";
import { subtitleTimingAtom } from "@/utils/atoms/subtitleTiming";
import { type MenuOption, usePlayerMenus } from "./usePlayerMenus";

let mockParams: Record<string, string> = {};
let mockOffline = false;
let mockStreams: object[] = [];
const mockReplace = jest.fn();
const mockUpdateSettings = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
}));
jest.mock("../contexts/VideoContext", () => ({
  useVideoContext: () => ({
    subtitleTracks: [
      { name: "Disable", index: -1 },
      { name: "English", index: 2 },
    ],
    audioTracks: [{ name: "AAC", index: 1 }],
  }),
}));
jest.mock("../contexts/PlayerContext", () => ({
  usePlayerContext: () => ({
    item: { Id: "item-1" },
    mediaSource: { Id: "source-1", MediaStreams: mockStreams },
    downloadedItem: {
      userData: {
        audioStreamIndex: 1,
        subtitleStreamIndex: 2,
        isTranscoded: false,
      },
    },
  }),
}));
jest.mock("@/providers/OfflineModeProvider", () => ({
  useOfflineMode: () => mockOffline,
}));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ replace: mockReplace }),
}));
// The real settings atom loads the screens that edit it.
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: { subtitleSize: 1 },
    pluginSettings: {},
    updateSettings: mockUpdateSettings,
  }),
}));

const checked = (options: MenuOption[]) =>
  options.filter((option) => option.selected).map((option) => option.label);

const menus = async () => (await renderHook(() => usePlayerMenus())).result;

// A download opens with blank track params, so the menu checked no audio row
// and no subtitle row, not even "Off", while the player played the
// downloaded tracks.
test("checks the tracks a download was made with", async () => {
  mockOffline = true;
  mockParams = { itemId: "item-1", audioIndex: "", subtitleIndex: "" };
  const { current } = await menus();

  expect(checked(current.audio)).toEqual(["AAC"]);
  expect(checked(current.subtitles)).toEqual(["English"]);
  // A file on the device has one quality.
  expect(current.quality).toEqual([]);
});

test("checks the tracks the route asks for", async () => {
  mockOffline = false;
  mockParams = { itemId: "item-1", audioIndex: "1", subtitleIndex: "-1" };
  const { current } = await menus();

  expect(checked(current.audio)).toEqual(["AAC"]);
  expect(checked(current.subtitles)).toEqual(["player.subtitles_off"]);
});

test("names tracks by language, without the codec", async () => {
  mockOffline = false;
  mockStreams = [
    {
      Type: "Audio",
      Index: 1,
      Codec: "aac",
      ChannelLayout: "stereo",
      DisplayTitle: "Japanese - AAC - Stereo - Default",
    },
    {
      Type: "Subtitle",
      Index: 2,
      Codec: "ass",
      DisplayTitle: "French - ASS",
    },
  ];
  const { current } = await menus();
  mockStreams = [];

  expect(current.audio.map(({ label }) => label)).toEqual(["Japanese"]);
  expect(current.subtitles.map(({ label }) => label)).toEqual([
    "player.subtitles_off",
    "French",
  ]);
});

test("a new quality plays the same tracks on from the same place", async () => {
  mockOffline = false;
  mockParams = {
    itemId: "item-1",
    audioIndex: "1",
    subtitleIndex: "2",
    playbackPosition: "600000000",
  };
  const { current } = await menus();
  const option = current.quality[1];
  await act(async () => option.onPress());

  const query = new URLSearchParams(mockReplace.mock.calls[0][0].split("?")[1]);
  expect(Object.fromEntries(query)).toEqual({
    itemId: "item-1",
    audioIndex: "1",
    subtitleIndex: "2",
    mediaSourceId: "source-1",
    bitrateValue: option.key,
    playbackPosition: "600000000",
  });
});

test("keeps the subtitle size in steps and in range", async () => {
  const { current } = await menus();
  current.setSubtitleSize(1.2000000000000002);
  current.setSubtitleSize(9);
  current.setSubtitleSize(0);
  expect(mockUpdateSettings.mock.calls.map(([update]) => update)).toEqual([
    { subtitleSize: 1.2 },
    { subtitleSize: 3 },
    { subtitleSize: 0.1 },
  ]);
});

test("moves the subtitles that show, and this video's only", async () => {
  mockOffline = false;
  mockStreams = [{ Index: 2, Type: "Subtitle" }];
  mockParams = { itemId: "item-1", audioIndex: "1", subtitleIndex: "2" };
  const result = await menus();
  expect(result.current.subtitleTiming).toBe(0);
  await act(async () => result.current.setSubtitleTiming?.(0.25));
  expect(result.current.subtitleTiming).toBe(0.25);
  await act(async () => result.current.setSubtitleTiming?.(99));
  expect(result.current.subtitleTiming).toBe(SUBTITLE_TIMING.max);

  await act(async () =>
    getDefaultStore().set(subtitleTimingAtom, { itemId: "other", seconds: 3 }),
  );
  expect(result.current.subtitleTiming).toBe(0);
});

test.each([
  ["they are off", "-1", []],
  [
    "the server burned them in",
    "2",
    [{ Index: 2, Type: "Subtitle", DeliveryMethod: "Encode" }],
  ],
])("offers no subtitle timing when %s", async (_, subtitleIndex, streams) => {
  mockOffline = false;
  mockStreams = streams;
  mockParams = { itemId: "item-1", audioIndex: "1", subtitleIndex };
  expect((await menus()).current.setSubtitleTiming).toBeUndefined();
});
