import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { useTVFocusKeeper } from "./useTVFocusKeeper";

const makeView = () => {
  const requestTVFocus = jest.fn();
  return {
    view: { requestTVFocus } as unknown as ViewInstance,
    requestTVFocus,
  };
};

const setup = async (initialProps: Parameters<typeof useTVFocusKeeper>[0]) =>
  renderHook(
    (props: Parameters<typeof useTVFocusKeeper>[0]) => useTVFocusKeeper(props),
    { initialProps },
  );

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const settle = () => act(async () => jest.advanceTimersByTime(1000));

test("asks again until the target has the focus, then stops", async () => {
  const { view, requestTVFocus } = makeView();
  const hook = await setup({ target: "scrubber", view, focused: "overlay" });
  await act(async () => jest.advanceTimersByTime(130));
  expect(requestTVFocus).toHaveBeenCalledTimes(2);

  await hook.rerender({ target: "scrubber", view, focused: "scrubber" });
  await settle();
  expect(requestTVFocus).toHaveBeenCalledTimes(2);
});

// Android moves the focus on by itself when the view that had it goes away.
test("corrects a focus that landed on something else on the way", async () => {
  const { view, requestTVFocus } = makeView();
  const hook = await setup({ target: "scrubber", view, focused: "overlay" });
  await hook.rerender({ target: "scrubber", view, focused: "episodes" });
  await settle();
  expect(requestTVFocus).toHaveBeenCalled();
});

test("leaves the viewer free to move once the target was reached", async () => {
  const { view, requestTVFocus } = makeView();
  const hook = await setup({ target: "scrubber", view, focused: "scrubber" });
  await hook.rerender({ target: "scrubber", view, focused: "more" });
  await settle();
  expect(requestTVFocus).not.toHaveBeenCalled();
});

test("brings the focus back when nothing holds it", async () => {
  const { view, requestTVFocus } = makeView();
  const hook = await setup({ target: "more", view, focused: "more" });
  await hook.rerender({ target: "more", view, focused: null });
  await settle();
  expect(requestTVFocus).toHaveBeenCalled();
});

test("a panel that closes hands the focus back to what opened it", async () => {
  const { view, requestTVFocus } = makeView();
  const hook = await setup({ target: "more", view, focused: "more" });
  await hook.rerender({ target: null, view, focused: "more" });
  await settle();
  expect(requestTVFocus).not.toHaveBeenCalled();

  await hook.rerender({ target: "more", view, focused: null });
  await settle();
  expect(requestTVFocus).toHaveBeenCalled();
});
