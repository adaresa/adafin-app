import { act, renderHook } from "@testing-library/react-native";
import { usePullToRefresh } from "./usePullToRefresh";

test("refreshes from the pull until the answer, and never by itself", async () => {
  let finish = () => {};
  const refresh = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const { result } = await renderHook(() => usePullToRefresh(refresh));
  expect(result.current.refreshing).toBe(false);
  expect(refresh).not.toHaveBeenCalled();

  await act(async () => result.current.onRefresh());
  expect(result.current.refreshing).toBe(true);
  await act(async () => finish());
  expect(result.current.refreshing).toBe(false);
});
