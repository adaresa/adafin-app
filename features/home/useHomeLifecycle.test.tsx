import { IsRestoringProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { useHomeLifecycle } from "./useHomeLifecycle";

const mockInvalidate = jest.fn();
let mockConnected = true;

jest.mock("expo-router", () => ({ useSegments: () => [] }));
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
