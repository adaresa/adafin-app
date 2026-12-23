import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { playDevicesAtom } from "@/features/remote/playDevices";
import { knownTvsAtom } from "./closedTvs";
import { OpenTvSheet } from "./OpenTvSheet";
import { TvLinkError } from "./protocol";

const mockOpen = jest.fn();
const mockPair = jest.fn();
jest.mock("./connect", () => ({
  openAdafinOnTv: (tv: unknown) => mockOpen(tv),
  pairWithTv: (...args: unknown[]) => mockPair(...args),
}));
const mockChoose = jest.fn();
jest.mock("@/features/remote/useChooseDevice", () => ({
  useChooseDevice: () => mockChoose,
}));
jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));
jest.mock("@/utils/atoms/api", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ basePath: "http://server" }, { Id: "me" }),
);
jest.mock("@/utils/log", () => ({ writeErrorLog: jest.fn() }));

const tv = { id: "a", name: "SHIELD (2)" };
const shield = {
  sessionId: "s",
  deviceId: "shield",
  name: "SHIELD",
  adafin: true,
};
const other = { ...shield, sessionId: "o", deviceId: "other", name: "Other" };

let store: ReturnType<typeof createStore>;
const show = async () => {
  const view = await render(
    <Provider store={store}>
      <OpenTvSheet tv={tv} />
    </Provider>,
  );
  await wait(0);
  return view;
};
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const type = async (text: string) => {
  await fireEvent.changeText(screen.getByTestId("tv-code"), text);
  await wait(0);
};

beforeEach(() => {
  jest.useFakeTimers();
  store = createStore();
  store.set(knownTvsAtom, [
    { userId: "me", deviceId: "shield", name: "SHIELD" },
    { userId: "me", deviceId: "other", name: "Other" },
  ]);
  store.set(playDevicesAtom, [other]);
  mockOpen.mockReset().mockResolvedValue(undefined);
  mockPair.mockReset();
  mockChoose.mockReset();
});
afterEach(() => jest.useRealTimers());

test("a TV that knows the phone opens, and is chosen once Adafin is there", async () => {
  await show();
  expect(screen.getByText("play_on.opening")).toBeTruthy();
  // Open all along: not the one that was asked for.
  expect(mockChoose).not.toHaveBeenCalled();
  await act(async () => store.set(playDevicesAtom, [other, shield]));
  await wait(0);
  expect(mockChoose).toHaveBeenCalledWith(shield);
  expect(store.get(knownTvsAtom)[0]).toEqual({
    userId: "me",
    deviceId: "shield",
    name: "SHIELD",
    networkId: "a",
  });
});

test("the first time asks for the code, and a wrong one again", async () => {
  mockOpen.mockRejectedValueOnce(new TvLinkError("unpaired"));
  const finish = jest
    .fn()
    .mockRejectedValueOnce(new TvLinkError("wrong_code"))
    .mockResolvedValueOnce(undefined);
  mockPair.mockResolvedValue({
    finish,
    cancel: jest.fn(),
    isOpen: () => true,
  });
  await show();
  expect(screen.getByText("play_on.code_help")).toBeTruthy();
  await type("38bc8");
  expect(finish).not.toHaveBeenCalled();
  await type("38bc88");
  expect(finish).toHaveBeenLastCalledWith("38BC88");
  expect(screen.getByText("play_on.code_wrong")).toBeTruthy();
  expect(screen.getByTestId("tv-code").props.value).toBe("");
  await type("38 bc-87");
  expect(finish).toHaveBeenLastCalledWith("38BC87");
  expect(screen.getByText("play_on.opening")).toBeTruthy();
  expect(mockOpen).toHaveBeenCalledTimes(2);
});

test("a code the TV refused itself is gone: it shows a new one", async () => {
  mockOpen.mockRejectedValueOnce(new TvLinkError("unpaired"));
  const finish = jest.fn().mockRejectedValue(new TvLinkError("wrong_code"));
  mockPair.mockResolvedValue({
    finish,
    cancel: jest.fn(),
    isOpen: () => false,
  });
  await show();
  await type("38BC88");
  expect(mockPair).toHaveBeenCalledTimes(2);
  expect(screen.getByText("play_on.code_wrong")).toBeTruthy();
});

test("says when Adafin doesn't come up, and tries again", async () => {
  await show();
  await wait(45_000);
  expect(screen.getByText("play_on.not_opened")).toBeTruthy();
  await fireEvent.press(screen.getByText("play_on.try_again"));
  await wait(0);
  expect(screen.getByText("play_on.opening")).toBeTruthy();
  expect(mockOpen).toHaveBeenCalledTimes(2);
});

test("closed by the person, it takes the code off the TV and chooses nothing", async () => {
  mockOpen.mockRejectedValueOnce(new TvLinkError("unpaired"));
  const cancel = jest.fn();
  mockPair.mockResolvedValue({ finish: jest.fn(), cancel });
  const first = await show();
  await first.unmount();
  expect(cancel).toHaveBeenCalled();

  const second = await show();
  await second.unmount();
  store.set(playDevicesAtom, [other, shield]);
  await wait(0);
  expect(mockChoose).not.toHaveBeenCalled();
});
