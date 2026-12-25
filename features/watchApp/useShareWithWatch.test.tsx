import { act, renderHook } from "@testing-library/react-native";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { WatchLinkNative } from "@/modules/watch-link";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { store } from "@/utils/store";
import { useShareWithWatch } from "./useShareWithWatch";

jest.mock("@/modules/watch-link", () => ({
  WatchLinkNative: { share: jest.fn() },
}));
const mockSettings = {
  rewindSkipTime: 10,
  forwardSkipTime: 30,
  autoPlayNextEpisode: true,
  skipIntro: "ask",
  skipOutro: "auto",
  skipRecap: "none",
  skipCommercial: "ask",
  skipPreview: "ask",
};
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: mockSettings }),
}));
jest.mock("@/utils/customHeaders", () => ({
  ...jest.requireActual("@/test-utils/customHeaders").customHeadersModule(),
  getJellyfinHeaders: () => ({ "X-Proxy": "a" }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>{children}</Provider>
);
const share = WatchLinkNative?.share as jest.Mock;
const signIn = (token: string | undefined) => {
  store.set(apiAtom, {
    basePath: "https://a.b",
    accessToken: token,
    deviceInfo: { id: "phone" },
  } as never);
  store.set(userAtom, token ? ({ Id: "me" } as never) : null);
};
const last = () => JSON.parse(share.mock.lastCall?.[0]);

beforeEach(() => {
  share.mockClear();
  signIn("t1");
});

test("hands the watch what it needs to be a remote by itself", async () => {
  await renderHook(() => useShareWithWatch(true), { wrapper });
  expect(last()).toEqual({
    server: "https://a.b",
    token: "t1",
    userId: "me",
    deviceId: "phone",
    headers: { "X-Proxy": "a" },
    backSeconds: 10,
    forwardSeconds: 30,
    offersNext: true,
    neverSkip: ["Recap"],
  });
});

test("says nothing before the stored session was read, which is not signed out", async () => {
  signIn(undefined);
  await renderHook(() => useShareWithWatch(false), { wrapper });
  expect(share).not.toHaveBeenCalled();
});

test("signs the watch out and in with the phone, and not again for the same account", async () => {
  const { rerender } = await renderHook(() => useShareWithWatch(true), {
    wrapper,
  });
  await rerender({});
  expect(share).toHaveBeenCalledTimes(1);
  await act(async () => signIn(undefined));
  expect(share).toHaveBeenLastCalledWith(null);
  await act(async () => signIn("t2"));
  expect(last().token).toBe("t2");
});
