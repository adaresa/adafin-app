import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { usePlaybackManager } from "./usePlaybackManager";

const EPISODE = { Id: "episode-2", SeriesId: "show-1", Type: "Episode" };
const NEIGHBOURS = [
  { Id: "episode-1", SeriesId: "show-1" },
  EPISODE,
  { Id: "episode-3", SeriesId: "show-1" },
];
const mockGetEpisodes = jest.fn(async () => ({
  data: { Items: NEIGHBOURS },
}));

jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    getDownloadedItemById: () => undefined,
    updateDownloadedItem: () => {},
    getDownloadedItems: () => [],
  }),
}));
jest.mock("./useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isConnected: true, serverConnected: true }),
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

const wrapperFor = (client: QueryClient) => {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return Wrapper;
};

// The player page and its controls each ask for the playing episode's
// neighbours, the controls once the page has its answer.
it("asks the server once for the neighbours the page and its controls share", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = wrapperFor(client);
  const page = await renderHook(
    () => usePlaybackManager({ item: EPISODE as never }),
    { wrapper },
  );
  await waitFor(() =>
    expect(page.result.current.nextItem?.Id).toBe("episode-3"),
  );

  const controls = await renderHook(
    () => usePlaybackManager({ item: EPISODE as never }),
    { wrapper },
  );

  expect(controls.result.current.nextItem?.Id).toBe("episode-3");
  expect(controls.result.current.previousItem?.Id).toBe("episode-1");
  expect(mockGetEpisodes).toHaveBeenCalledTimes(1);
  client.clear();
});
