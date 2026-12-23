import { act, renderHook } from "@testing-library/react-native";
import { requireOptionalNativeModule } from "expo";
import { stubReactNative } from "@/test-utils/reactNative";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

stubReactNative({ OS: "android", isTV: true });

const { canMatchDisplayRefreshRate, useMatchDisplayRefreshRate } =
  require("./displayRefreshRate") as typeof import("./displayRefreshRate");

const native = {
  matchDisplayRefreshRate: jest.fn(async () => {}),
  restoreDisplayRefreshRate: jest.fn(async () => {}),
};

const player = (rate: number | undefined, enabled = true) =>
  renderHook(
    (props: { rate: number | undefined; enabled: boolean }) =>
      useMatchDisplayRefreshRate(props.rate, props.enabled),
    { initialProps: { rate, enabled } },
  );

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(requireOptionalNativeModule).mockReturnValue(native as never);
});
afterEach(() => jest.useRealTimers());

const settle = () => act(async () => void jest.runAllTimers());

test("matches once the rate is known, and gives the TV back after the player", async () => {
  const { rerender, unmount } = await player(undefined);
  expect(native.matchDisplayRefreshRate).not.toHaveBeenCalled();

  await rerender({ rate: 23.976, enabled: true });
  expect(native.matchDisplayRefreshRate).toHaveBeenCalledWith(23.976);

  await unmount();
  await settle();
  expect(native.restoreDisplayRefreshRate).toHaveBeenCalledTimes(1);
});

test("does nothing while the setting is off", async () => {
  await (await player(25, false)).unmount();
  expect(native.matchDisplayRefreshRate).not.toHaveBeenCalled();
  await settle();
});

// Each switch is a black screen: one episode's player opens before or just after the last one closes.
test.each(["before", "after"])(
  "the next episode's player, opened %s the last one closes, takes the rate over",
  async (when) => {
    const last = await player(25);
    if (when === "after") await last.unmount();
    const next = await player(25);
    if (when === "before") await last.unmount();
    await settle();
    expect(native.restoreDisplayRefreshRate).not.toHaveBeenCalled();

    await next.unmount();
    await settle();
    expect(native.restoreDisplayRefreshRate).toHaveBeenCalledTimes(1);
  },
);

test("an app built before this has nothing to offer", async () => {
  jest.mocked(requireOptionalNativeModule).mockReturnValue({} as never);
  expect(canMatchDisplayRefreshRate()).toBe(false);
  await (await player(25)).unmount();
  await settle();
});
