// How many answers in a row a show's page waits for: the page's own hooks,
// nested as ShowDetailScreen nests them, against a server 300 ms away.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import { Text } from "react-native";
import { userAtom } from "@/utils/atoms/api";
import { useSeriesQueries } from "./useSeriesQueries";
import { useSeasonEpisodes } from "./video/useSeasonEpisodes";

const LATENCY_MS = 300;
const mockSlow = <T,>(data: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(data), LATENCY_MS));

const show: BaseItemDto = {
  Id: "series-1",
  Type: "Series",
  Name: "A Show",
  ImageTags: { Primary: "tag" },
};
const mockEpisodes = [1, 2].map((season) => ({
  Id: `episode-${season}`,
  Type: "Episode",
  Name: `Episode of season ${season}`,
  SeriesId: "series-1",
  SeasonId: `season-${season}`,
  ParentIndexNumber: season,
  IndexNumber: 1,
}));
/** How many episodes, from the first, are watched. */
let mockWatched = 0;
const mockItem = jest.fn(() =>
  mockSlow({ ...show, Overview: "The full item" }),
);

// Only its atom is used here; the component needs the native player.
jest.mock("@/features/detail/SeasonPicker", () => ({
  seasonIndexAtom: jest.requireActual("jotai").atom({}),
}));
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({ refreshKey: 0, getDownloadedItems: () => [] }),
}));
jest.mock("@/utils/atoms/api", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom({ basePath: "http://server" }), userAtom: atom(null) };
});
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireMock("@/utils/atoms/api"),
);
jest.mock("@/utils/jellyfin/user-library/getUserItemData", () => ({
  getUserItemData: () => mockItem(),
}));
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getShowApi: () => ({
    getSeasons: () =>
      mockSlow({
        data: {
          Items: [1, 2].map((n) => ({
            Id: `season-${n}`,
            IndexNumber: n,
            Name: `Season ${n}`,
          })),
        },
      }),
    getEpisodes: async ({
      seasonId,
      fields,
    }: {
      seasonId?: string;
      fields: string[];
    }) => {
      const files = fields.includes("MediaSources");
      const watched = mockWatched;
      // Every episode's files at once is the show's slow answer.
      if (files && !seasonId) await mockSlow(null).then(() => mockSlow(null));
      return mockSlow({
        data: {
          Items: mockEpisodes
            .filter((e) => !seasonId || e.SeasonId === seasonId)
            .map((e) => ({
              ...e,
              UserData: { Key: "", Played: e.ParentIndexNumber <= watched },
              ...(files && { MediaSources: [{ Id: e.Id }] }),
            })),
        },
      });
    },
  }),
}));

const Season = ({
  item,
  allEpisodes,
}: {
  item: BaseItemDto;
  allEpisodes?: BaseItemDto[];
}) => {
  const { episodes } = useSeasonEpisodes(item, {
    isOffline: false,
    ready: allEpisodes !== undefined,
    allEpisodes,
  });
  const count = (list?: BaseItemDto[]) =>
    list?.filter((e) => e.MediaSources).length;
  return (
    <>
      {episodes?.map((e) => (
        <Text key={e.Id}>{e.Name}</Text>
      ))}
      <Text>{`files: season ${count(episodes)}, show ${count(allEpisodes)}`}</Text>
    </>
  );
};
const Page = () => {
  const { item, allEpisodes } = useSeriesQueries("series-1", false);
  return item ? (
    <>
      <Text>{item.Name}</Text>
      <Text>{item.Overview ?? "no overview yet"}</Text>
      <Season item={item} allEpisodes={allEpisodes} />
    </>
  ) : null;
};

let client: QueryClient;
const open = async () => {
  const store = createStore();
  store.set(userAtom, { Id: "user" });
  await render(
    <QueryClientProvider client={client}>
      <JotaiProvider store={store}>
        <Page />
      </JotaiProvider>
    </QueryClientProvider>,
  );
};
const answers = (count: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(count * LATENCY_MS + 20);
  });

beforeEach(() => {
  jest.useFakeTimers();
  mockWatched = 0;
  // No garbage collection timer: it keeps Jest from exiting.
  client = new QueryClient({
    defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
  });
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

describe("Opening a show", () => {
  test("from a card draws it at once, and its episodes after one answer", async () => {
    client.setQueryData(["home", "shelf"], { items: [show] });

    await open();
    expect(screen.getByText("A Show")).toBeTruthy();

    await answers(1);
    expect(screen.getByText("Episode of season 1")).toBeTruthy();
    expect(screen.queryByText("Episode of season 2")).toBeNull();
    // The list's copy only stands in: the full item was asked for.
    expect(screen.getByText("The full item")).toBeTruthy();
    expect(screen.getByText("files: season 0, show 0")).toBeTruthy();

    // The files follow: the season's first, then the whole show's.
    await answers(1);
    expect(screen.getByText("files: season 1, show 0")).toBeTruthy();
    await answers(2);
    expect(screen.getByText("files: season 1, show 2")).toBeTruthy();
  });

  test("a mark made while the files load is not undone by them", async () => {
    client.setQueryData(["home", "shelf"], { items: [show] });
    await open();
    // The light list is in and the full one is out, holding what was so before the mark.
    await answers(1);
    mockWatched = 1;
    await act(async () => {
      void client.invalidateQueries({ queryKey: ["AllEpisodes"] });
    });
    await answers(3);
    // And another while they are asked for again.
    mockWatched = 2;
    await act(async () => {
      void client.invalidateQueries({ queryKey: ["AllEpisodes"] });
    });
    await answers(12);

    const full = client.getQueryData<BaseItemDto[]>([
      "AllEpisodes",
      "series-1",
      false,
      null,
    ]);
    expect(full?.map((e) => e.UserData?.Played)).toEqual([true, true]);
  });

  test("again draws the full list it kept, and asks for no light one", async () => {
    client.setQueryData(["AllEpisodes", "series-1", false, null], mockEpisodes);
    await open();
    await answers(3);
    expect(client.getQueryData(["AllEpisodes", "series-1", "light"])).toBe(
      undefined,
    );
  });

  test("from a link takes two answers, not three", async () => {
    await open();
    expect(screen.queryByText("A Show")).toBeNull();

    await answers(1);
    expect(screen.getByText("A Show")).toBeTruthy();

    await answers(1);
    expect(screen.getByText("Episode of season 1")).toBeTruthy();
  });
});
