import { render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet, Text } from "react-native";
import { SettingsPage } from "./SettingsPage";

// Shorter than the status bar and a bar together, as in the account sheet.
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 56,
}));
const mockSetOptions = jest.fn();
const mockNavigation = { setOptions: mockSetOptions };
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));

let mockOnScroll: (event: { contentOffset: { y: number } }) => void;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useAnimatedScrollHandler: (handler: typeof mockOnScroll) => {
    mockOnScroll = handler;
  },
  __esModule: true,
}));

const realOS = Platform.OS;
afterEach(() => {
  Platform.OS = realOS;
});

/** How visible the bar's title is, drawn afresh: the stub does not animate. */
const barOpacity = async () => {
  const { headerTitle } = mockSetOptions.mock.lastCall?.[0] ?? {};
  await render(headerTitle());
  const title = screen.getByText("Playback", { includeHiddenElements: true });
  return StyleSheet.flatten(title.parent?.props.style).opacity;
};

it.each([
  ["ios", -56],
  ["android", 0],
] as const)(
  "the bar takes the title on %s only once the page's own is gone",
  async (os, rest) => {
    Platform.OS = os;
    await render(
      <SettingsPage title='Playback'>
        <Text>Rows</Text>
      </SettingsPage>,
    );
    const scrollTo = (y: number) => mockOnScroll({ contentOffset: { y } });

    expect(await barOpacity()).toBe(0);
    scrollTo(rest + 20);
    expect(await barOpacity()).toBe(0);
    scrollTo(rest + 100);
    expect(await barOpacity()).toBe(1);
    scrollTo(rest);
    expect(await barOpacity()).toBe(0);
  },
);
