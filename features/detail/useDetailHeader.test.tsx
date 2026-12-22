import { act, render, screen } from "@testing-library/react-native";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
const IDENTITY = { y: 180, height: 160 };

let handlers: ReturnType<typeof useDetailHeader>;

function Page({ title }: { title?: string }) {
  handlers = useDetailHeader(title);
  return null;
}

const layout = (rect: { y: number; height: number }) =>
  ({ nativeEvent: { layout: rect } }) as LayoutChangeEvent;

const openPage = async (title?: string) => {
  mockSetOptions.mockClear();
  await render(<Page title={title} />);
  return mockSetOptions.mock.lastCall[0];
};

/** The bar and its title at a scroll offset, as the screen draws them. */
const opacityAt = async (
  element: React.ReactElement,
  y: number,
): Promise<number> => {
  handlers.onScroll({
    nativeEvent: { contentOffset: { y } },
  } as NativeSyntheticEvent<NativeScrollEvent>);
  await render(element);
  const node = screen.toJSON();
  if (!node || Array.isArray(node)) throw new Error("nothing drawn");
  await act(async () => node.props.onLayout?.(layout({ y: 0, height: BAR })));
  await screen.rerender(element);
  const drawn = screen.toJSON();
  if (!drawn || Array.isArray(drawn)) throw new Error("nothing drawn");
  return Number(StyleSheet.flatten(drawn.props.style).opacity);
};

test("the bar is clear over the picture and solid before the title reaches it", async () => {
  const options = await openPage("Charade");
  const background = options.headerBackground();
  expect(await opacityAt(background, 0)).toBe(0);
  // Nothing fades before the page is measured.
  expect(await opacityAt(background, 1000)).toBe(0);

  handlers.onTitleLayout(layout(IDENTITY));
  expect(await opacityAt(background, 0)).toBe(0);
  expect(await opacityAt(background, IDENTITY.y - BAR)).toBe(1);
});

test("the bar takes the name over once the title has gone under it", async () => {
  const options = await openPage("Charade");
  handlers.onTitleLayout(layout(IDENTITY));
  await opacityAt(options.headerBackground(), 0);
  const title = options.headerTitle();
  expect(await opacityAt(title, IDENTITY.y - BAR)).toBe(0);
  expect(await opacityAt(title, IDENTITY.y + IDENTITY.height - BAR)).toBe(1);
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
