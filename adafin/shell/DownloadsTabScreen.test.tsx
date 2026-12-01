import { fireEvent, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { manhwaTabVisibleAtom } from "@/adafin/manhwa/session/state";
import { DownloadsTabScreen } from "./DownloadsTabScreen";

const mockSetOptions = jest.fn();

jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
}));
jest.mock("@/adafin/manhwa/session/state", () => {
  const { atom } = jest.requireActual("jotai");
  return { manhwaTabVisibleAtom: atom(false) };
});
// The two screens have their own specs; here only which one shows.
jest.mock("@/app/(auth)/(tabs)/(home)/downloads/index", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>video downloads</Text> };
});
jest.mock("@/adafin/manhwa/downloads/DownloadsScreen", () => {
  const { Text } = jest.requireActual("react-native");
  return { DownloadsScreen: () => <Text>chapter downloads</Text> };
});

beforeEach(() => {
  jest.clearAllMocks();
  getDefaultStore().set(manhwaTabVisibleAtom as never, false as never);
});

const renderTab = () => render(<DownloadsTabScreen />);

describe("The Downloads tab", () => {
  // Without manhwa there is nothing to choose between: no control.
  test("is the video downloads alone without manhwa", async () => {
    await renderTab();

    expect(screen.getByText("video downloads")).toBeTruthy();
    expect(screen.queryByText("adafin.shell.downloads_chapters")).toBeNull();
  });

  test("switches to the chapters with manhwa", async () => {
    getDefaultStore().set(manhwaTabVisibleAtom as never, true as never);
    await renderTab();
    expect(screen.getByText("video downloads")).toBeTruthy();

    await fireEvent.press(
      screen.getByLabelText("adafin.shell.downloads_chapters"),
    );

    expect(screen.getByText("chapter downloads")).toBeTruthy();
    expect(screen.queryByText("video downloads")).toBeNull();
    // The video screen's storage button would stay in the header, dead.
    const options = mockSetOptions.mock.calls.at(-1)?.[0];
    expect(options.headerRight()).toBeNull();
  });
});
