import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { rememberTVFocus } from "@/utils/tvFocusReturn";
import { useTVFirstCard } from "./useTVFirstCard";

let mockOnScreen = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockOnScreen }));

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

beforeEach(() => {
  jest.useFakeTimers();
  mockOnScreen = true;
});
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

test("asks however long the cards took, if nobody moved", async () => {
  const { card, ready } = await setUp();
  // A tab and then Sort take it as the page opens.
  rememberTVFocus(null);
  rememberTVFocus(null);
  await wait(3000);
  await ready(true);
  await wait(60);
  expect(card.requestTVFocus).toHaveBeenCalled();
});

test("leaves the focus with someone already walking the buttons", async () => {
  const { card, ready } = await setUp();
  rememberTVFocus(null);
  await wait(1000);
  rememberTVFocus(null);
  await ready(true);
  await wait(2000);
  expect(card.requestTVFocus).not.toHaveBeenCalled();
});

test("leaves it with a panel opened in the meantime", async () => {
  const { card, ready } = await setUp();
  await wait(1000);
  mockOnScreen = false;
  await ready(false);
  await ready(true);
  await wait(2000);
  expect(card.requestTVFocus).not.toHaveBeenCalled();
});
