import { act, renderHook } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { useAutoHide } from "./useAutoHide";

const TIMEOUT = 4000;

const renderAutoHide = async (active: boolean) => {
  const onHide = jest.fn();
  const view = await renderHook(
    (props: { active: boolean }) =>
      useAutoHide({ ...props, timeout: TIMEOUT, onHide }),
    { initialProps: { active } },
  );
  return { onHide, ...view };
};

const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
    .mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("hides the controls after a while without a touch", async () => {
  const { onHide } = await renderAutoHide(true);
  await wait(TIMEOUT - 1);
  expect(onHide).not.toHaveBeenCalled();
  await wait(1);
  expect(onHide).toHaveBeenCalledTimes(1);
});

test("a touch starts the wait again", async () => {
  const { onHide, result } = await renderAutoHide(true);
  await wait(TIMEOUT - 1000);
  await act(async () => result.current());
  await wait(TIMEOUT - 1);
  expect(onHide).not.toHaveBeenCalled();
  await wait(1);
  expect(onHide).toHaveBeenCalledTimes(1);
});

test("leaves the controls up while paused, scrubbing or in a panel", async () => {
  const { onHide, result, rerender } = await renderAutoHide(true);
  await rerender({ active: false });
  await act(async () => result.current());
  await wait(TIMEOUT * 3);
  expect(onHide).not.toHaveBeenCalled();
});

test("never hides them from a screen reader", async () => {
  jest
    .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
    .mockResolvedValue(true);
  const { onHide, result } = await renderAutoHide(true);
  await act(async () => result.current());
  await wait(TIMEOUT * 3);
  expect(onHide).not.toHaveBeenCalled();
});
