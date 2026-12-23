import type { ViewInstance } from "react-native";
import { keepTVFocusOpener, rememberTVFocus } from "./tvFocusReturn";

const view = () => {
  const requestTVFocus = jest.fn();
  return {
    requestTVFocus,
    instance: { requestTVFocus } as unknown as ViewInstance,
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("asks again for the opener until it holds the focus", () => {
  const card = view();
  rememberTVFocus(card.instance);
  const giveBack = keepTVFocusOpener();

  giveBack();
  jest.advanceTimersByTime(130);
  expect(card.requestTVFocus).toHaveBeenCalledTimes(2);
  rememberTVFocus(card.instance);
  jest.runAllTimers();

  expect(card.requestTVFocus).toHaveBeenCalledTimes(2);
});

test("leaves the focus where the user moved it", () => {
  const card = view();
  rememberTVFocus(card.instance);
  const giveBack = keepTVFocusOpener();

  giveBack();
  rememberTVFocus(view().instance);
  jest.runAllTimers();

  expect(card.requestTVFocus).not.toHaveBeenCalled();
});
