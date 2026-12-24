import { IsRestoringProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { eventBus } from "@/utils/eventBus";
import { useHomeLifecycle } from "./useHomeLifecycle";

const mockInvalidate = jest.fn();
let mockConnected = true;

let mockHomeInFront = true;
const mockNavigation = {
  getParent: () => ({ isFocused: () => mockHomeInFront }),
};
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isConnected: mockConnected }),
}));
jest.mock("@/hooks/useRefreshLibraryOnFocus", () => ({
  useRefreshLibraryOnFocus: () => {},
}));
jest.mock("@/hooks/useRevalidatePlaybackProgressCache", () => ({
  useInvalidatePlaybackProgressCache: () => mockInvalidate,
}));
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({ cleanCacheDirectory: async () => {} }),
}));
jest.mock("@/providers/IntroSheetProvider", () => ({
  useIntroSheet: () => ({ showIntro: () => {} }),
}));
jest.mock("@/providers/JellyfinProvider", () => ({
  pendingAccountSaveAtom: "pendingAccountSave",
}));
jest.mock("jotai", () => ({
  ...jest.requireActual("jotai"),
  useAtomValue: () => null,
}));
jest.mock("@/utils/mmkv", () => ({
  storage: { getBoolean: () => true },
}));

let restoring = true;
const Wrapper = ({ children }: { children: ReactNode }) => (
  <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>
);

beforeEach(() => {
  mockInvalidate.mockClear();
  mockConnected = true;
  restoring = true;
});

// A launch mounts Home before the persisted cache is back. Marked stale then,
// the restored answers came back fresh and Home was not refreshed at launch.
it("refreshes watch progress at launch once the persisted cache is back", async () => {
  const { rerender } = await renderHook(
    () => useHomeLifecycle({ current: null }),
    { wrapper: Wrapper },
  );
  expect(mockInvalidate).not.toHaveBeenCalled();

  restoring = false;
  await rerender({});

  expect(mockInvalidate).toHaveBeenCalledTimes(1);
});

it("refreshes once, not again on a later render", async () => {
  restoring = false;
  const { rerender } = await renderHook(
    () => useHomeLifecycle({ current: null }),
    { wrapper: Wrapper },
  );
  await rerender({});

  expect(mockInvalidate).toHaveBeenCalledTimes(1);
});

// The bar tells of a press before it changes tab.
it("scrolls Home up only when Home is already the tab in front", async () => {
  const scrollTo = jest.fn();
  await renderHook(() => useHomeLifecycle({ current: { scrollTo } as never }), {
    wrapper: Wrapper,
  });

  mockHomeInFront = false;
  eventBus.emit("scrollToTop");
  expect(scrollTo).not.toHaveBeenCalled();

  mockHomeInFront = true;
  eventBus.emit("scrollToTop");
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});
