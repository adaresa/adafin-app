import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { useDirectPlayerMedia } from "./useDirectPlayerMedia";

const mockAsked: Record<string, unknown>[] = [];

jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  const { makeApi } = jest.requireActual("@/test-utils/jellyfinApi");
  return { apiAtom: atom(makeApi()), userAtom: atom({ Id: "user-1" }) };
});
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({ getDownloadedItemById: () => undefined }),
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
const mockSettings = {};
jest.mock("@/utils/atoms/settings", () => ({
  getActivePlayerType: () => "mpv",
  useSettings: () => ({ settings: mockSettings }),
}));
jest.mock("@/utils/jellyfin/bitrateTest", () => ({
  detectBitrate: async () => 12_000_000,
}));
jest.mock("@/features/player/cachedPlayItem", () => ({
  cachedPlayItem: (_client: unknown, Id: string) => ({ Id, Type: "Movie" }),
}));
jest.mock("@/utils/jellyfin/media/getStreamUrl", () => ({
  getStreamUrl: async (asked: Record<string, unknown>) => {
    mockAsked.push(asked);
    return { mediaSource: { Id: "s" }, sessionId: "p", url: "/video" };
  },
}));

const route = {
  itemId: "film",
  audioIndex: "1",
  subtitleIndex: "-1",
  mediaSourceId: "s",
  bitrateValue: "max",
  offline: "false",
  playbackPosition: "50",
};
const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

// The browser's player changes track without a new screen, so the route it was
// opened with no longer says what to ask for.
test("negotiates again with other tracks and another start when asked to", async () => {
  const noop = () => {};
  const stopped = { current: false };
  const { result } = await renderHook(
    () =>
      useDirectPlayerMedia({
        route,
        isPlaybackStoppedRef: stopped,
        setTracksReady: noop,
        onNewItem: noop,
      }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.stream).not.toBeNull());
  expect(mockAsked.at(-1)).toMatchObject({
    audioStreamIndex: 1,
    subtitleStreamIndex: -1,
    startTimeTicks: 50,
  });

  await act(async () => {
    await result.current.refetchStreamRef.current?.({
      audioIndex: 2,
      startTicks: 900,
    });
  });
  expect(mockAsked.at(-1)).toMatchObject({
    audioStreamIndex: 2,
    subtitleStreamIndex: -1,
    startTimeTicks: 900,
  });
});
