/**
 * Home's re-renders: a refetch that brings the same answers draws no card
 * again, and a card whose data changed is drawn with the new data.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { makeItems } from "@/test-utils/baseItems";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { apiAtom } from "@/utils/atoms/api";
import { HomeScreen } from "./HomeScreen";

// Every card calls `useCardPress` once per render: it counts card renders.
const mockCardRenders: string[] = [];
jest.mock("@/design/components/cardParts", () => {
  const actual = jest.requireActual("@/design/components/cardParts");
  return {
    ...actual,
    useCardPress: (card: { id: string }, onPress?: unknown) => {
      mockCardRenders.push(card.id);
      return actual.useCardPress(card, onPress);
    },
  };
});
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
jest.mock("@/features/syncplay/SyncPlayButton", () => ({
  SyncPlayButton: () => null,
}));
const mockPlay = async () => {};
jest.mock("@/components/PlayButton", () => ({
  useCastOrDevicePlay: () => mockPlay,
}));
jest.mock("@/features/remote/usePlayElsewhere", () => ({
  usePlayElsewhere: () => undefined,
}));
jest.mock("@/hooks/usePlayMedia", () => ({ usePlayMedia: () => mockPlay }));
jest.mock(
  "@/hooks/useNetworkStatus",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock("@/providers/IntroSheetProvider", () => ({
  useIntroSheet: () => ({ showIntro: () => {} }),
}));
jest.mock("@/hooks/useRefreshLibraryOnFocus", () => ({
  useRefreshLibraryOnFocus: () => {},
}));
jest.mock("@/hooks/useRevalidatePlaybackProgressCache", () => ({
  useInvalidatePlaybackProgressCache: () => () => {},
}));
jest.mock("@/hooks/useRemapHiddenLibraries", () => ({
  useRemapHiddenLibraries: () => {},
}));

const api = getDefaultStore().get(apiAtom) as ReturnType<typeof makeApi>;
const resume = makeItems(3, "Resume", "Movie").map((item) => ({
  ...item,
  RunTimeTicks: 60 * 60 * 10_000_000,
  UserData: { Key: item.Id ?? "", PlaybackPositionTicks: 10 * 60 * 10_000_000 },
}));
const latest = makeItems(4, "Latest", "Movie");

const stubServer = (resumeItems: BaseItemDto[]) => {
  api.mock.reset();
  api.mock.onGet(/\/UserViews/).reply(200, { Items: [] });
  api.mock.onGet(/\/UserItems\/Resume/).reply(200, { Items: resumeItems });
  api.mock.onGet(/\/Shows\/NextUp/).reply(200, { Items: [] });
  api.mock
    .onGet(/\/Items\?/)
    .reply((config) => [
      200,
      { Items: config.url?.includes("DateCreated") ? latest : [] },
    ]);
};

const renderHome = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await render(
    <QueryClientProvider client={client}>
      <HomeScreen />
    </QueryClientProvider>,
  );
  await screen.findAllByText("Resume 2");
  await screen.findByText("Latest 3");
  return client;
};

/** What Home's focus and pull-to-refresh do: every Home query again. */
const refetchHome = async (client: QueryClient) => {
  await act(async () => {
    await client.refetchQueries({ queryKey: ["home"] });
  });
};

beforeEach(() => {
  mockCardRenders.length = 0;
});

test("a refetch with the same answers draws no card again", async () => {
  stubServer(resume);
  const client = await renderHome();
  mockCardRenders.length = 0;

  await refetchHome(client);
  await refetchHome(client);

  expect(mockCardRenders).toEqual([]);
});

test("a refetch with a changed item draws that card again, with its data", async () => {
  stubServer(resume);
  const client = await renderHome();
  mockCardRenders.length = 0;

  // Resume 0 stands in the hero, so Continue's first card is the next one.
  stubServer([
    resume[0],
    { ...resume[1], Name: "Resume 1, renamed" },
    resume[2],
  ]);
  await refetchHome(client);

  expect(await screen.findAllByText("Resume 1, renamed")).not.toHaveLength(0);
  expect(new Set(mockCardRenders)).toEqual(new Set(["jellyfin:Resume-1"]));
});
