import { fireEvent, render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { ComingUpLine } from "./ComingUpLine";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

const atFontScale = (fontScale: number) =>
  jest
    .spyOn(ReactNative, "useWindowDimensions")
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
beforeEach(() => atFontScale(1));
afterEach(() => jest.restoreAllMocks());

const title = (name: string) => ({
  key: name,
  title: name,
  release: { kind: "movie", day: "2999-01-14" } as const,
});

test("takes no space with nothing coming up", async () => {
  await render(<ComingUpLine titles={[]} onPress={jest.fn()} />);
  expect(screen.toJSON()).toBeNull();
});

test("names the first, counts the rest, and opens the requests", async () => {
  const onPress = jest.fn();
  await render(
    <ComingUpLine titles={[title("A Film"), title("B")]} onPress={onPress} />,
  );
  expect(screen.getByText("A Film")).toBeTruthy();
  expect(screen.getByText("adafin.coming_up.more_short")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("coming-up"));
  expect(onPress).toHaveBeenCalled();
});

test("gives the date the count's room at larger text, and still says it", async () => {
  atFontScale(1.6);
  await render(
    <ComingUpLine titles={[title("A Film"), title("B")]} onPress={jest.fn()} />,
  );
  expect(screen.queryByText("adafin.coming_up.more_short")).toBeNull();
  expect(screen.getByLabelText(/adafin\.coming_up\.more/)).toBeTruthy();
});
