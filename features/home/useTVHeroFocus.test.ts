import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { rememberTVFocus } from "@/utils/tvFocusReturn";
import { useTVHeroFocus } from "./useTVHeroFocus";

let mockOnScreen = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockOnScreen }));

const view = () => ({ requestTVFocus: jest.fn() });
type Fake = ReturnType<typeof view>;

const setUp = async (ids: string[], starts: boolean) => {
  const views: Record<string, Fake> = Object.fromEntries(
    ids.map((id) => [id, view()]),
  );
  const hook = await renderHook(
    (props: { ids: string[] }) => useTVHeroFocus(props.ids, starts),
    { initialProps: { ids } },
  );
  for (const id of ids)
    hook.result.current.refSetterOf(id)(views[id] as unknown as ViewInstance);
  return { ...hook, views };
};
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  mockOnScreen = true;
});
afterEach(() => jest.useRealTimers());

test("the first card asks until it has the focus, then lets go", async () => {
  const { result, views } = await setUp(["a", "b"], true);
  await wait(60);
  expect(views.a.requestTVFocus).toHaveBeenCalledTimes(1);
  result.current.onCardFocus("a");
  await wait(80);
  result.current.onCardBlur("a");
  result.current.onCardFocus("b");
  await wait(2000);
  expect(views.a.requestTVFocus).toHaveBeenCalledTimes(1);
});

test("a slow start is asked for longer, unless something has the focus", async () => {
  const { views } = await setUp(["a", "b"], true);
  await wait(4000);
  expect(views.a.requestTVFocus).toHaveBeenCalledTimes(10);

  for (const taken of [
    () => rememberTVFocus(null),
    () => eventBus.emit(TV_NAV_BAR_FOCUSED),
  ]) {
    const { views } = await setUp(["a", "b"], true);
    await wait(1000);
    views.a.requestTVFocus.mockClear();
    taken();
    await wait(4000);
    expect(views.a.requestTVFocus).not.toHaveBeenCalled();
  }
});

test("under a page opened by a link, asks once Home is seen", async () => {
  mockOnScreen = false;
  const { rerender, views } = await setUp(["a", "b"], true);
  await wait(4000);
  expect(views.a.requestTVFocus).not.toHaveBeenCalled();
  mockOnScreen = true;
  await rerender({ ids: ["a", "b"] });
  await wait(60);
  expect(views.a.requestTVFocus).toHaveBeenCalled();
});

test("asks for nothing on a later visit", async () => {
  const { views } = await setUp(["a", "b"], false);
  await wait(2000);
  expect(views.a.requestTVFocus).not.toHaveBeenCalled();
});

test("back from the player, the focus follows the watched card to the front", async () => {
  const { result, rerender, views } = await setUp(["a", "b"], false);
  result.current.onCardPlay("b");
  mockOnScreen = false;
  await rerender({ ids: ["a", "b"] });
  mockOnScreen = true;
  await rerender({ ids: ["a", "b"] });
  await wait(60);
  result.current.onCardFocus("b");
  await wait(200);
  result.current.onCardFocus("a");
  await rerender({ ids: ["b", "a"] });
  views.b.requestTVFocus.mockClear();
  await wait(60);
  expect(views.b.requestTVFocus).toHaveBeenCalled();
});
