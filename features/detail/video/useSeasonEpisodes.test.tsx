import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { DownloadedItem } from "@/providers/Downloads/types";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { seasonIndexAtom } from "../seasonIndex";
import { useSeasonEpisodes } from "./useSeasonEpisodes";

let mockDownloads: DownloadedItem[] = [];
let mockRefreshKey = 0;
const mockShowApi = { getSeasons: jest.fn(), getEpisodes: jest.fn() };

jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getShowApi: () => mockShowApi,
}));

jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    refreshKey: mockRefreshKey,
    getDownloadedItems: () => mockDownloads,
  }),
}));
jest.mock("@/utils/atoms/api", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom(null), userAtom: atom(null) };
});

const SERIES: BaseItemDto = { Id: "series-1", Type: "Series", Name: "Show" };

const episode = (season: number, name: string): DownloadedItem =>
  ({
    item: {
      Id: `episode-${season}-${name}`,
      Type: "Episode",
      Name: name,
      SeriesId: SERIES.Id,
      ParentIndexNumber: season,
      IndexNumber: 1,
      SeasonName: `Season ${season}`,
    },
  }) as DownloadedItem;

/** The show's page, open on season 1 with its one episode listed. */
const renderPage = async (isOffline: boolean) => {
  const store = createStore();
  if (!isOffline) {
    store.set(apiAtom, { basePath: "http://server" } as Api);
    store.set(userAtom, { Id: "user" });
  }
  store.set(seasonIndexAtom, { [SERIES.Id!]: 1 });
  // No garbage collection timer nor retry: either keeps Jest from exiting.
  const client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Number.POSITIVE_INFINITY, retry: false },
    },
  });
  // Every render's state and episodes, so one that blanks for a moment shows.
  const seen: string[] = [];
  const view = await renderHook(
    () => {
      const page = useSeasonEpisodes(SERIES, { isOffline, ready: true });
      seen.push(
        `${page.state}: ${page.episodes?.map((e) => e.Name).join(", ") ?? ""}`,
      );
      return page;
    },
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      ),
    },
  );
  const names = () => view.result.current.episodes?.map((e) => e.Name);
  await waitFor(() => expect(names()).toEqual(["Pilot"]));
  return { store, seen, names, rerender: () => view.rerender(undefined) };
};

// One episode downloaded in season 1 and one in season 2: deleting the season 1
// episode leaves season 1 with nothing to list.
test("offline, moves to the next season when the open one's last episode is deleted", async () => {
  mockDownloads = [episode(1, "Pilot"), episode(2, "Return")];
  const { store, names, rerender } = await renderPage(true);

  mockDownloads = [episode(2, "Return")];
  mockRefreshKey++;
  await rerender();

  await waitFor(() => expect(names()).toEqual(["Return"]));
  expect(store.get(seasonIndexAtom)[SERIES.Id!]).toBe(2);
});

// A delete and a finished download in one refresh leave the count the same.
// Keyed on the count, the page would keep the deleted episode and miss the new one.
test("offline, lists a swapped episode when the download count stays the same", async () => {
  mockDownloads = [episode(1, "Pilot")];
  const { names, rerender } = await renderPage(true);

  mockDownloads = [episode(1, "Second")];
  mockRefreshKey++;
  await rerender();

  await waitFor(() => expect(names()).toEqual(["Second"]));
});

// Closing the player after an episode is a download refresh too: the list must
// not blank for one that changed nothing on this show.
test("offline, keeps the episodes on screen through a download refresh", async () => {
  mockDownloads = [episode(1, "Pilot")];
  const { seen, names, rerender } = await renderPage(true);
  const settled = seen.at(-1);
  seen.length = 0;

  mockRefreshKey++;
  await rerender();

  await waitFor(() => expect(names()).toEqual(["Pilot"]));
  expect(new Set(seen)).toEqual(new Set([settled]));
});

// Online the list is the server's: a download that finishes must neither blank
// it nor ask for it again.
test("online, a download refresh keeps the episodes and asks the server nothing", async () => {
  mockDownloads = [];
  mockShowApi.getSeasons.mockResolvedValue({
    data: { Items: [{ Id: "season-1", Name: "Season 1", IndexNumber: 1 }] },
  });
  mockShowApi.getEpisodes.mockResolvedValue({
    data: { Items: [{ Id: "episode-1", Name: "Pilot" }] },
  });
  const { seen, names, rerender } = await renderPage(false);
  const settled = seen.at(-1);
  seen.length = 0;
  mockShowApi.getSeasons.mockClear();
  mockShowApi.getEpisodes.mockClear();

  mockDownloads = [episode(1, "Pilot")];
  mockRefreshKey++;
  await rerender();

  expect(names()).toEqual(["Pilot"]);
  expect(new Set(seen)).toEqual(new Set([settled]));
  expect(mockShowApi.getSeasons).not.toHaveBeenCalled();
  expect(mockShowApi.getEpisodes).not.toHaveBeenCalled();
});
