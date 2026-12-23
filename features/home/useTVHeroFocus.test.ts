import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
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
