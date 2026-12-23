import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import { apiAtom } from "@/providers/JellyfinProvider";
import { makeApi } from "@/test-utils/jellyfinApi";
import { writeErrorLog } from "@/utils/log";
import { TVLibraries } from "./TVLibraries";

jest.mock("@/providers/JellyfinProvider", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule(null, { Id: "user-1" }),
);
jest.mock("@/utils/atoms/settings", () =>
  jest
    .requireActual("@/test-utils/settings")
    .makeSettingsModule({ hiddenLibraries: [] }),
);
// The rows draw a backdrop only when a preview item has one.

const LIVE_TV = { Id: "livetv-1", Name: "Live TV", CollectionType: "livetv" };
const MOVIES = { Id: "movies-1", Name: "Movies", CollectionType: "movies" };

const PLAYLISTS = {
  Id: "playlists-1",
  Name: "Playlists",
  CollectionType: "playlists",
};

type Node = ReturnType<typeof screen.toJSON>;
const preferredFocusNodes = (node: Node | string): unknown[] => {
  if (!node || typeof node === "string") return [];
  if (Array.isArray(node)) return node.flatMap(preferredFocusNodes);
  const self = node.props?.hasTVPreferredFocus === true ? [node] : [];
  return [
    ...self,
    ...(node.children ?? []).flatMap((c) => preferredFocusNodes(c as Node)),
  ];
};

const renderLibraries = async (
  views: object[],
  channels: [number, object] = [200, { Items: [], TotalRecordCount: 42 }],
  count = 12,
) => {
  const api = makeApi();
  api.mock.onGet(/\/UserViews\?/).reply(200, { Items: views });
  api.mock.onGet(/\/LiveTv\/Channels\?/).reply(...channels);
  api.mock
    .onGet(/\/Items\?/)
    .reply(200, { Items: [], TotalRecordCount: count });
  const store = createStore();
  store.set(apiAtom, api);
  const client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Number.POSITIVE_INFINITY, retry: false },
    },
  });
  await render(
    <QueryClientProvider client={client}>
      <JotaiProvider store={store}>
        <TVLibraries />
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return api;
};

describe("TVLibraries", () => {
  // Channels are not children of the Live TV view: counting its items gives 0.
  test("counts the channels of the Live TV view", async () => {
    const api = await renderLibraries([LIVE_TV]);

    await waitFor(() =>
      expect(screen.getByText("library.holds.channels")).toBeTruthy(),
    );
    const urls = api.mock.history.get.map((request) => request.url ?? "");
    expect(urls.filter((url) => url.includes("/Items?"))).toEqual([]);
  });

  test("leaves out playlists when there are none", async () => {
    await renderLibraries([PLAYLISTS, MOVIES]);
    await waitFor(() => expect(screen.getByText("Playlists")).toBeTruthy());

    await screen.unmount();
    await renderLibraries([PLAYLISTS, MOVIES], undefined, 0);
    await waitFor(() =>
      expect(screen.getByText("library.holds.movies")).toBeTruthy(),
    );
    expect(screen.queryByText("Playlists")).toBeNull();
  });

  test("films and shows come before collections and playlists", async () => {
    await renderLibraries([
      { Id: "b", Name: "Collections", CollectionType: "boxsets" },
      PLAYLISTS,
      MOVIES,
      { Id: "s", Name: "Shows", CollectionType: "tvshows" },
    ]);
    // The playlists row waits for a request of its own.
    await waitFor(() => expect(screen.getByText("Playlists")).toBeTruthy());
    const names = screen
      .getAllByText(/^(Collections|Playlists|Movies|Shows)$/)
      .map(({ children }) => children[0]);
    expect(names).toEqual(["Movies", "Shows", "Collections", "Playlists"]);
  });

  // The channel count is its own request: when it fails, the other rows keep
  // their counts, as they did when Live TV was counted with them.
  test("keeps the other counts when the channel count fails", async () => {
    await renderLibraries([LIVE_TV, MOVIES], [500, {}]);

    await waitFor(() =>
      expect(screen.getByText("library.holds.movies")).toBeTruthy(),
    );
    expect(screen.getByText("Live TV")).toBeTruthy();
    expect(screen.queryByText("library.holds.channels")).toBeNull();
    expect(writeErrorLog).toHaveBeenCalledWith(
      "Failed to count the Live TV channels",
      expect.anything(),
    );
  });

  // A tab root that sets hasTVPreferredFocus pulls the focus off the tvOS tab
  // bar the moment the tab first mounts, so swiping across the bar landed on
  // the first library.
  test("leaves the initial focus on the tab bar", async () => {
    await renderLibraries([MOVIES, LIVE_TV]);

    await waitFor(() =>
      expect(screen.getByText("library.holds.movies")).toBeTruthy(),
    );
    expect(preferredFocusNodes(screen.toJSON())).toHaveLength(0);
  });
});
