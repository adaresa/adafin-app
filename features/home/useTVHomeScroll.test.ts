import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { rememberTVFocus } from "@/utils/tvFocusReturn";
import { useTVHomeScroll } from "./useTVHomeScroll";

let mockOnScreen = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockOnScreen }));
jest.mock("@/hooks/useTVBackPress", () => ({ useTVBackPress: () => {} }));

const view = () => ({ requestTVFocus: jest.fn() });
const held = (fake: ReturnType<typeof view>) =>
  rememberTVFocus(fake as unknown as ViewInstance);
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const setUp = async () => {
  const hook = await renderHook(() => useTVHomeScroll());
  const scrollTo = jest.fn();
  hook.result.current.scrollRef.current = { scrollTo } as never;
  const show = async (onScreen: boolean) => {
    mockOnScreen = onScreen;
    await hook.rerender({});
  };
  return { scrollTo, show };
};

beforeEach(() => {
  jest.useFakeTimers();
  mockOnScreen = true;
});
afterEach(() => jest.useRealTimers());

test("the remote coming up to the bar brings the page's top back", async () => {
  const { scrollTo } = await setUp();
  eventBus.emit(TV_NAV_BAR_FOCUSED);
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

// Android gives the focus to the bar, or to the first card it finds, when the
// page over Home closes. Home used to scroll to its top for it.
test("back from a page, Home stays where it was and its card gets the focus back", async () => {
  const { scrollTo, show } = await setUp();
  const card = view();
  held(card);
  await show(false);
  held(view());
  await show(true);
  eventBus.emit(TV_NAV_BAR_FOCUSED);
  held(view());
  await wait(130);
  expect(card.requestTVFocus).toHaveBeenCalledTimes(2);
  expect(scrollTo).not.toHaveBeenCalled();

  held(card);
  await wait(2000);
  expect(card.requestTVFocus).toHaveBeenCalledTimes(2);
  eventBus.emit(TV_NAV_BAR_FOCUSED);
  expect(scrollTo).toHaveBeenCalled();
});

test("under a page opened by a link, nothing of an earlier page is asked for", async () => {
  held(view());
  const before = view();
  held(before);
  mockOnScreen = false;
  const { show } = await setUp();
  await show(true);
  await wait(2000);
  expect(before.requestTVFocus).not.toHaveBeenCalled();
});
