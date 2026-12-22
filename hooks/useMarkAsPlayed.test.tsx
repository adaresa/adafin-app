import { renderHook } from "@testing-library/react-native";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";
import { useMarkItemsPlayed } from "./useMarkAsPlayed";

const mockMarkPlayed = jest.fn<Promise<void>, [string]>();
const mockInvalidate = jest.fn(async () => {});

jest.mock("./useHaptic", () => ({ useHaptic: () => () => {} }));
jest.mock("./usePlaybackManager", () => ({
  usePlaybackManager: () => ({
    markItemPlayed: mockMarkPlayed,
    markItemUnplayed: jest.fn(),
  }),
}));
jest.mock("./useRevalidatePlaybackProgressCache", () => ({
  useInvalidatePlaybackProgressCache: () => mockInvalidate,
}));
jest.mock("@/utils/log", () => ({ writeErrorLog: jest.fn() }));

const items = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ Id: `item-${index}` }));

const mark = async (count: number) => {
  const { result } = await renderHook(() => useMarkItemsPlayed(), {
    wrapper: JotaiQueryWrapper,
  });
  return result.current(items(count), true);
};

describe("useMarkItemsPlayed", () => {
  beforeEach(() => {
    mockMarkPlayed.mockReset();
    mockInvalidate.mockClear();
  });

  test("marks a long list a few at a time, every item once", async () => {
    let running = 0;
    let most = 0;
    mockMarkPlayed.mockImplementation(async () => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
    });

    await expect(mark(20)).resolves.toBe(true);
    expect(new Set(mockMarkPlayed.mock.calls.map(([id]) => id)).size).toBe(20);
    expect(mockMarkPlayed).toHaveBeenCalledTimes(20);
    expect(most).toBeLessThanOrEqual(8);
  });

  test("answers false when the server refuses, and still refreshes", async () => {
    mockMarkPlayed.mockRejectedValue(new Error("offline"));

    await expect(mark(2)).resolves.toBe(false);
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
  });
});
