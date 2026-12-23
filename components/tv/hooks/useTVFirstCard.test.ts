import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { rememberTVFocus } from "@/utils/tvFocusReturn";
import { useTVFirstCard } from "./useTVFirstCard";

const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const setUp = async () => {
  const card = { requestTVFocus: jest.fn() };
  const { result, rerender } = await renderHook(
    ({ ready }: { ready: boolean }) => useTVFirstCard(ready),
    { initialProps: { ready: false } },
  );
  result.current(card as unknown as ViewInstance);
  return { card, ready: (ready: boolean) => rerender({ ready }) };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("asks for the first card once, not again for a new order", async () => {
  const { card, ready } = await setUp();
  rememberTVFocus(null);
  await ready(true);
  await wait(60);
  rememberTVFocus(card as unknown as ViewInstance);
  await ready(false);
  await ready(true);
  await wait(2000);
  expect(card.requestTVFocus).toHaveBeenCalledTimes(1);
});

test("leaves the focus with someone already walking the buttons", async () => {
  const { card, ready } = await setUp();
  for (let move = 0; move < 3; move++) rememberTVFocus(null);
  await ready(true);
  await wait(2000);
  expect(card.requestTVFocus).not.toHaveBeenCalled();
});
