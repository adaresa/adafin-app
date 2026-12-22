import { act, renderHook } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { PLAYER_CHROME } from "../constants";
import {
  subtitleSizeLimitAtom,
  useRaisedSubtitles,
} from "./useRaisedSubtitles";

const mockSetPosition = jest.fn();
jest.mock("../contexts/PlayerContext", () => ({
  usePlayerContext: () => mockContext,
}));
const mockContext = {
  playerRef: { current: { setSubtitlePosition: mockSetPosition } },
  tracksReady: true,
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const last = () => mockSetPosition.mock.calls.at(-1)?.[0];

test("lifts the subtitles over the controls and lets them down again", async () => {
  const { rerender, unmount } = await renderHook(
    (covered: number) => useRaisedSubtitles({ covered }),
    { initialProps: 0.3 },
  );
  expect(last()).toBe(70);

  await rerender(0.1);
  await rerender(0);
  // Not through controls that are still fading.
  expect(last()).toBe(70);
  await act(async () => {
    jest.advanceTimersByTime(PLAYER_CHROME.SUBTITLE_DROP_MS);
  });
  expect(last()).toBe(100);

  await rerender(0.3);
  // Picture in picture: the controls go, the video plays on.
  await unmount();
  expect(last()).toBe(100);
});

test("keeps them below the middle, however tall the controls", async () => {
  await renderHook(() => useRaisedSubtitles({ covered: 0.8 }));
  expect(last()).toBe(50);
});

test("holds large subtitles to the room under the center buttons", async () => {
  const limit = () => getDefaultStore().get(subtitleSizeLimitAtom);
  const { rerender, unmount } = await renderHook(
    (room: number | undefined) => useRaisedSubtitles({ covered: 0.3, room }),
    { initialProps: 0.18 as number | undefined },
  );
  expect(limit()).toBeCloseTo(1.5);
  // The normal size always stands, however little room there is.
  await rerender(0.05);
  expect(limit()).toBe(1);
  await rerender(undefined);
  expect(limit()).toBe(Number.POSITIVE_INFINITY);

  await rerender(0.18);
  await unmount();
  expect(limit()).toBe(Number.POSITIVE_INFINITY);
});

test("takes them out of sight while scrubbing", async () => {
  const { rerender } = await renderHook(
    (hidden: boolean) => useRaisedSubtitles({ covered: 0.3, hidden }),
    { initialProps: true },
  );
  expect(last()).toBeGreaterThan(100);
  await rerender(false);
  expect(last()).toBe(70);
});
