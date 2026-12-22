import { renderHook } from "@testing-library/react-native";
import { useLeaveWhenGone } from "./useLeaveWhenGone";

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
let mockFocused = true;

jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));

// A new router object on every render, which is what the real hook hands out
// whenever the navigation state changes.
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  mockFocused = true;
});

describe("useLeaveWhenGone", () => {
  test("stays while there is something to show", async () => {
    const { rerender } = await renderHook(
      (gone: boolean) => useLeaveWhenGone(gone),
      { initialProps: false },
    );
    await rerender(false);

    expect(mockBack).not.toHaveBeenCalled();
  });

  // Deleting the last downloaded episode of a series must not leave its
  // offline page empty, to be closed by hand.
  test("goes back when the content disappears", async () => {
    const { rerender } = await renderHook(
      (gone: boolean) => useLeaveWhenGone(gone),
      { initialProps: false },
    );
    await rerender(true);

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  test("goes back only once, however often the screen renders", async () => {
    const { rerender } = await renderHook(
      (gone: boolean) => useLeaveWhenGone(gone),
      { initialProps: true },
    );
    await rerender(true);
    await rerender(true);

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  // The last song deleted from Now playing, over the album's page: "back" there
  // would close the player.
  test("waits for the page to be on top", async () => {
    mockFocused = false;
    const { rerender } = await renderHook(
      (gone: boolean) => useLeaveWhenGone(gone),
      { initialProps: false },
    );
    await rerender(true);
    expect(mockBack).not.toHaveBeenCalled();

    mockFocused = true;
    await rerender(true);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  // "GO_BACK was not handled" with nothing under the page.
  test("with nothing to go back to, opens Downloads instead", async () => {
    mockCanGoBack = false;
    const { rerender } = await renderHook(
      (gone: boolean) => useLeaveWhenGone(gone),
      { initialProps: false },
    );
    await rerender(true);

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(saved)");
  });
});
