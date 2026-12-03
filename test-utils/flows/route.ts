/**
 * The route a flow test's screen is on: its params, and leaving it. A screen
 * renders on its own here, with no navigator, so where a press would go is
 * read from `router` (`@/test-utils/expoRouter`). Mock expo-router with it:
 *
 *   jest.mock("expo-router", () =>
 *     jest.requireActual("@/test-utils/flows/route").expoRouterModule);
 */
import { act } from "@testing-library/react-native";
import { expoRouterModule as unitModule } from "@/test-utils/expoRouter";

type Removal = (event: {
  data: { action: { type: string } };
  repeat: () => void;
}) => void;

interface HeaderSearchBarOptions {
  onChangeText?: (event: { nativeEvent: { text: string } }) => void;
  onSearchButtonPress?: (event: { nativeEvent: { text: string } }) => void;
}

const state: {
  params: Record<string, string>;
  removal?: { held: boolean; onRemove?: Removal };
  /** What the screen last set on its header, as `navigation.setOptions` merges it. */
  header: { headerSearchBarOptions?: HeaderSearchBarOptions };
} = { params: {}, header: {} };

const navigation = {
  setOptions: (options: object) => {
    state.header = { ...state.header, ...options };
  },
  addListener: () => () => {},
  removeListener: () => {},
  getState: () => ({ routes: [] }),
  reset: () => {},
  isFocused: () => true,
  canGoBack: () => false,
};

export const route = {
  /** Opens the screen on `params`, as the route's search params. */
  open(params: Record<string, string>) {
    state.params = params;
  },
  /** The params of a pushed href such as `/player/direct-player?itemId=…`. */
  paramsOf(href: unknown): Record<string, string> {
    const query = String(href).split("?")[1] ?? "";
    return Object.fromEntries(new URLSearchParams(query));
  },
  /** Back, as the header button, a swipe or hardware back send it. */
  async back() {
    await act(async () => {
      const removal = state.removal;
      if (removal?.held) {
        removal.onRemove?.({
          data: { action: { type: "GO_BACK" } },
          repeat: () => {},
        });
      }
    });
  },
  /** Types into the header's search field, the system's own on iOS. */
  async search(text: string) {
    const options = state.header.headerSearchBarOptions;
    if (!options?.onChangeText)
      throw new Error("No search field in the header");
    await act(async () => {
      options.onChangeText?.({ nativeEvent: { text } });
    });
  },
  reset() {
    state.params = {};
    state.removal = undefined;
    state.header = {};
  },
};

export const expoRouterModule = {
  ...unitModule,
  // Plain values the router re-exports from React Navigation.
  DarkTheme: jest.requireActual(
    "expo-router/build/react-navigation/native/theming/DarkTheme",
  ).DarkTheme,
  Stack: { Screen: () => null },
  useNavigation: () => navigation,
  useLocalSearchParams: () => state.params,
  // The screen under test is the one on top.
  useIsFocused: () => true,
  usePreventRemove: (held: boolean, onRemove?: Removal) => {
    state.removal = { held, onRemove };
  },
};
