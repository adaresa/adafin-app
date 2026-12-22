import { act, render, screen } from "@testing-library/react-native";
import { Keyboard, Text } from "react-native";
import { SignInPage } from "./SignInPage";

jest.mock("@/design/components/AdafinMark", () => {
  const { Text: Mark } = jest.requireActual("react-native");
  return { AdafinMark: () => <Mark>mark</Mark> };
});
let mockHeight = 667;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 375, height: mockHeight, scale: 2, fontScale: 1 }),
}));

const listeners = new Map<string, () => void>();
beforeEach(() => {
  listeners.clear();
  jest.spyOn(Keyboard, "addListener").mockImplementation(((
    name: string,
    listener: () => void,
  ) => {
    listeners.set(name, listener);
    return { remove: () => listeners.delete(name) };
  }) as unknown as typeof Keyboard.addListener);
});
afterEach(() => jest.restoreAllMocks());

const typeOn = async (height: number, centered = false) => {
  mockHeight = height;
  await render(
    <SignInPage title='Log in' centered={centered}>
      <Text>form</Text>
    </SignInPage>,
  );
  await act(() => listeners.get("keyboardWillShow")?.());
};

test("the mark makes room for the button while typing on a small phone", async () => {
  await typeOn(667);
  expect(screen.queryByText("mark")).toBeNull();
  expect(screen.getByText("Log in")).toBeTruthy();

  await act(() => listeners.get("keyboardWillHide")?.());
  expect(screen.getByText("mark")).toBeTruthy();
});

test("the mark stays on a large phone", async () => {
  await typeOn(956);
  expect(screen.getByText("mark")).toBeTruthy();
});

test("the people do not move when a sheet over them opens the keyboard", async () => {
  await typeOn(667, true);
  expect(screen.getByText("mark")).toBeTruthy();
});
