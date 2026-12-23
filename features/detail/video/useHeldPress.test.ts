import { act, renderHook } from "@testing-library/react-native";
import { useHeldPress } from "./useHeldPress";

let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));

const early = jest.fn();
const late = jest.fn();
const setup = (ready: boolean) =>
  renderHook(
    (props: { press: () => void; ready: boolean }) =>
      useHeldPress(props.press, props.ready),
    { initialProps: { press: early, ready } },
  );

beforeEach(() => {
  mockFocused = true;
  early.mockClear();
  late.mockClear();
});

test("runs at once when ready", async () => {
  const { result } = await setup(true);
  await act(async () => result.current());
  expect(early).toHaveBeenCalledTimes(1);
});

test("runs an early press once, as it is when ready", async () => {
  const { result, rerender } = await setup(false);
  await act(async () => result.current());
  await act(async () => result.current());
  expect(early).not.toHaveBeenCalled();

  await rerender({ press: late, ready: true });
  await rerender({ press: late, ready: true });
  expect(early).not.toHaveBeenCalled();
  expect(late).toHaveBeenCalledTimes(1);
});

test("forgets an early press when the screen is left", async () => {
  const { result, rerender } = await setup(false);
  await act(async () => result.current());
  mockFocused = false;
  await rerender({ press: late, ready: false });
  mockFocused = true;
  await rerender({ press: late, ready: true });
  expect(late).not.toHaveBeenCalled();
});
