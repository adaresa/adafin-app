import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { usePlaybackManager } from "./usePlaybackManager";

const episode = (number: number) => ({
  Id: `episode-${number}`,
  SeriesId: "show-1",
  Type: "Episode",
  ParentIndexNumber: 1,
  IndexNumber: number,
});
let mockDownloaded: number[] = [];
let mockServerConnected = true;
const mockGetEpisodes = jest.fn();

jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    getDownloadedItemById: () => undefined,
    updateDownloadedItem: () => {},
    getDownloadedItems: () =>
      mockDownloaded.map((number) => ({ item: episode(number) })),
  }),
}));
jest.mock("./useNetworkStatus", () => ({
  useNetworkStatus: () => ({
    isConnected: true,
    serverConnected: mockServerConnected,
  }),
}));
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getSessionApi: () => ({}),
  getUserDataApi: () => ({}),
  getShowApi: () => ({ getEpisodes: mockGetEpisodes }),
}));
// The atoms stand in as tags; useAtomValue answers by tag.
jest.mock("@/providers/JellyfinProvider", () => ({
  apiAtom: "api",
  userAtom: "user",
}));
jest.mock("@/utils/atoms/shuffleQueue", () => ({
  shuffleQueueAtom: "shuffle",
}));
jest.mock("jotai", () => ({
  ...jest.requireActual("jotai"),
  useAtomValue: (atom: unknown) =>
    atom === "user"
      ? { Id: "alice" }
      : atom === "api"
        ? { basePath: "http://jellyfin.local" }
        : null,
}));

/** Expects what follows a downloaded episode 2: an episode's id, or none. */
const expectNext = async (
  streamsAfterDownloads: boolean,
  expected: string | undefined,
) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = await renderHook(
    () =>
      usePlaybackManager({
        item: episode(2) as never,
        isOffline: true,
        streamsAfterDownloads,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  // Time for a wrong one to turn up.
  if (!expected) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  // The right one takes two queries, longer than any fixed wait on a busy machine.
  await waitFor(() => expect(result.current.nextItem?.Id).toBe(expected));
  // Unmounted first, or the cache's five-minute timer keeps Jest alive.
  await unmount();
  client.clear();
};

beforeEach(() => {
  mockDownloaded = [1, 2];
  mockServerConnected = true;
  mockGetEpisodes.mockReset();
  mockGetEpisodes.mockResolvedValue({
    data: { Items: [episode(1), episode(2), episode(3)] },
  });
});

describe("the episode after the last downloaded one", () => {
  it("is the server's next one when it may stream", async () => {
    await expectNext(true, "episode-3");
  });

  it("is none where streaming is not wanted, and asks the server nothing", async () => {
    await expectNext(false, undefined);
    expect(mockGetEpisodes).not.toHaveBeenCalled();
  });

  it("is none while the server can't be reached", async () => {
    mockServerConnected = false;
    await expectNext(true, undefined);
    expect(mockGetEpisodes).not.toHaveBeenCalled();
  });

  it("stays the downloaded one when there is one", async () => {
    mockDownloaded = [2, 5];
    await expectNext(true, "episode-5");
    expect(mockGetEpisodes).not.toHaveBeenCalled();
  });

  it("is none after a show's last episode", async () => {
    mockGetEpisodes.mockResolvedValue({
      data: { Items: [episode(1), episode(2)] },
    });
    await expectNext(true, undefined);
  });
});
