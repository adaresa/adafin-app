import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { useReaderStatusBar } from "./useReaderStatusBar";

const mockSetOptions = jest.fn();
const mockNavigation = { setOptions: mockSetOptions };
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));

const hidden = () => mockSetOptions.mock.lastCall?.[0].statusBarHidden;

describe("useReaderStatusBar", () => {
  const platform = Platform.OS;
  beforeEach(() => mockSetOptions.mockClear());
  afterEach(() => {
    Platform.OS = platform;
  });

  test("the iPhone's status bar comes and goes with the controls", async () => {
    Platform.OS = "ios";
    const view = await renderHook(
      ({ visible }: { visible: boolean }) => useReaderStatusBar(visible),
      { initialProps: { visible: true } },
    );
    expect(hidden()).toBe(false);

    await view.rerender({ visible: false });
    expect(hidden()).toBe(true);

    await view.rerender({ visible: true });
    expect(hidden()).toBe(false);
  });

  test("closing a chapter with the controls hidden brings the bar back", async () => {
    Platform.OS = "ios";
    const view = await renderHook(() => useReaderStatusBar(false));
    expect(hidden()).toBe(true);

    await view.unmount();
    expect(hidden()).toBe(false);
  });

  test("Android's bars are left to the reader's layout", async () => {
    Platform.OS = "android";
    const view = await renderHook(() => useReaderStatusBar(false));
    await view.unmount();
    expect(mockSetOptions).not.toHaveBeenCalled();
  });
});
