import { act, render, screen } from "@testing-library/react-native";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
} from "react-native";
import { useDetailHeader } from "./useDetailHeader";

const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
}));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

const BAR = 100;
const TITLE = { y: 234, height: 104 };

let handlers: ReturnType<typeof useDetailHeader>;

function Page({ title, buttons }: { title?: string; buttons?: number }) {
  handlers = useDetailHeader(title, null, buttons);
  return null;
}

const layout = (rect: { y: number; height: number }) =>
  ({ nativeEvent: { layout: rect } }) as LayoutChangeEvent;

const openPage = async (title?: string, buttons?: number) => {
  mockSetOptions.mockClear();
  await render(<Page title={title} buttons={buttons} />);
  return mockSetOptions.mock.lastCall[0];
};

/** A header part at a scroll offset, as the screen draws it: the bar's own layers by testID. */
const opacityAt = async (
  element: React.ReactElement,
  y: number,
  layer?: string,
): Promise<number> => {
  handlers.onScroll({
    nativeEvent: { contentOffset: { y } },
  } as NativeSyntheticEvent<NativeScrollEvent>);
  await render(element);
  const root = screen.root;
  if (!root) throw new Error("nothing drawn");
  await act(async () => root.props.onLayout?.(layout({ y: 0, height: BAR })));
  await screen.rerender(element);
  const drawn = layer ? screen.getByTestId(layer) : screen.root;
  return Number(StyleSheet.flatten(drawn?.props.style).opacity);
};

test("the bar is clear over the picture and solid before the title reaches it", async () => {
  const options = await openPage("Charade");
  const background = options.headerBackground();
  const solidAt = (y: number) => opacityAt(background, y, "header-solid");
  // Nothing fades before the page is measured.
  expect(await solidAt(1000)).toBe(0);

  handlers.onTitleLayout(layout(TITLE));
  expect(await solidAt(0)).toBe(0);
  expect(await solidAt(TITLE.y - BAR)).toBe(1);
});

// Turning solid over the picture drew a black band with a hard edge.
test("over the picture only a soft shade comes in behind the clock", async () => {
  const options = await openPage("Charade");
  handlers.onTitleLayout(layout(TITLE));
  const background = options.headerBackground();
  const shadeAt = (y: number) => opacityAt(background, y, "header-shade");
  expect(await shadeAt(0)).toBe(0);
  expect(await opacityAt(background, 40, "header-solid")).toBe(0);
  expect(await shadeAt(40)).toBeGreaterThan(0.4);
});

test("the bar takes the name over once the title has gone under it", async () => {
  const options = await openPage("Charade");
  handlers.onTitleLayout(layout(TITLE));
  await opacityAt(options.headerBackground(), 0);
  const title = options.headerTitle();
  expect(await opacityAt(title, TITLE.y - BAR)).toBe(0);
  expect(await opacityAt(title, TITLE.y + TITLE.height - BAR)).toBe(1);
});

test("a page still loading has a clear bar with no name and no buttons", async () => {
  const options = await openPage();
  expect(options).toMatchObject({
    title: "",
    headerTitle: "",
    headerTransparent: true,
    headerRight: undefined,
  });
});

// iOS puts its own glass behind the buttons.
test("Android gets a dark disc behind the buttons, for a bright picture", async () => {
  const drawn = async (os: "ios" | "android") => {
    jest.replaceProperty(Platform, "OS", os);
    const options = await openPage("Charade", 1);
    await render(options.headerBackground());
    return screen.queryByTestId("header-buttons-disc") !== null;
  };
  expect(await drawn("android")).toBe(true);
  expect(await drawn("ios")).toBe(false);
});
