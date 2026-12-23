// Spec for app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/series/[id].tsx.
// It lives here rather than next to the page because Expo Router turns every
// file under app/ into a route. Whether the page draws is under test: the
// sections it holds are stubbed, and useSeriesQueries has its own spec.
// Adafin (M11): on the phone the route draws the detail template
// (features/detail/video/ShowDetailScreen.tsx); the same two cases hold for it.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";

const mockPlay = jest.fn();
const mockEpisodes: { light: BaseItemDto[]; full?: BaseItemDto[] } = {
  light: [],
  full: [],
};
const mockItem: { current: BaseItemDto | null } = { current: null };

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "series-1" }),
  useNavigation: () => ({ setOptions: () => {} }),
  useIsFocused: () => true,
}));
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
// The template reads the atoms where the provider keeps them: the same
// atoms, so both see the same api.
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("@/features/detail/useSeriesQueries", () => ({
  useSeriesQueries: () => ({
    item: mockItem.current,
    allEpisodes: mockEpisodes.light,
    episodesWithFiles: mockEpisodes.full,
    filesSettled: Boolean(mockEpisodes.full),
    isLoading: false,
  }),
}));
// The template's images and controls animate; the double runs them at once.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    getDownloadedItems: () => [],
    getDownloadedItemById: () => undefined,
    refreshKey: 0,
  }),
}));
jest.mock("@/components/PlayButton", () => ({
  usePlayButtonPress: (item: unknown, options: unknown) =>
    jest
      .requireActual("react")
      .useCallback(() => mockPlay(item, options), [item, options]),
}));
jest.mock("@/features/remote/usePlaysOn", () => ({
  usePlaysOn: () => undefined,
}));
jest.mock("@/features/detail/video/useVideoHeaderActions", () => ({
  useVideoHeaderActions: () => ({
    onScroll: () => {},
    onTitleLayout: () => {},
  }),
}));
jest.mock("@/features/detail/video/useVideoMore", () => ({
  useVideoMore: () => ({
    action: { key: "more", label: "More" },
    overlays: null,
  }),
}));
// No server: the template's Next Up and seasons answer empty at once.
// Seerr's "Request more" (its own spec: useSeriesRequest.test.tsx).
jest.mock("@/features/detail/video/useSeriesRequest", () => ({
  useSeriesRequest: () => undefined,
}));
jest.mock("@/features/search/useRequestSheet", () => ({
  useRequestSheet: () => ({ open: () => {}, sheet: null }),
}));
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  ...jest.requireActual("@jellyfin/sdk/lib/utils/api"),
  getShowApi: () => ({
    getNextUp: async () => ({ data: { Items: [] } }),
    getSeasons: async () => ({ data: { Items: [] } }),
    getEpisodes: async () => ({ data: { Items: [] } }),
  }),
}));
jest.mock("@/features/detail/video/VideoDownload", () => ({
  VideoDownloadControl: () => null,
  VideoBatchDownloadControl: () => null,
}));
jest.mock("@/features/detail/video/EpisodeRow", () => ({
  EpisodeRow: () => null,
}));
jest.mock("@/hooks/useMarkAsPlayed", () => ({
  useMarkAsPlayed: () => () => {},
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: () => {} }),
}));
jest.mock("@/features/detail/ItemPeopleSections", () => ({
  ItemPeopleSections: () => null,
}));
jest.mock("@/components/Ratings", () => ({ Ratings: () => null }));
jest.mock("@/hooks/useLeaveWhenGone", () => ({ useLeaveWhenGone: () => {} }));
jest.mock("@/hooks/useShuffleQueue", () => ({
  playableQueueItems: () => [],
  useShuffleQueue: () => ({ startShuffle: () => {} }),
}));
jest.mock("@/features/detail/SeasonPicker", () => ({
  SeasonPicker: () => null,
  seasonIndexAtom: jest.requireActual("jotai").atom({}),
}));
jest.mock("@/components/SimilarItems", () => ({ SimilarItems: () => null }));
jest.mock("@/features/detail/tv/TVShowScreen", () => ({
  TVShowScreen: () => null,
}));
jest.mock("@/features/syncplay/SyncPlayButton", () => ({
  SyncPlayButton: () => null,
}));

const renderPage = async (item: BaseItemDto) => {
  mockItem.current = item;
  const Page =
    require("@/app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/series/[id]").default;
  await render(<Page />, { wrapper: JotaiQueryWrapper });
  return Page;
};

// The first render requires the whole page, the template's imports with it,
// which takes longer than the default 5 s while the full suite runs.
jest.setTimeout(20_000);

beforeEach(() => {
  mockEpisodes.light = [];
  mockEpisodes.full = [];
  mockPlay.mockClear();
});

describe("series page", () => {
  // getItemImageUrl answers null for a series without artwork, where the old
  // helper built an untagged URL; the page hid itself, episodes included.
  test("shows a series that has no artwork", async () => {
    await renderPage({ Id: "series-1", Name: "A Show", Type: "Series" });

    expect(await screen.findByText("A Show")).toBeTruthy();
  });

  // Pressed as it appears, Play has no tracks to ask for: subtitles would be off.
  test("holds an early press on Play until the episode's file is listed", async () => {
    const light: BaseItemDto = {
      Id: "episode-1",
      Type: "Episode",
      Name: "Pilot",
      ParentIndexNumber: 1,
      IndexNumber: 1,
    };
    const source = {
      Id: "source-1",
      DefaultSubtitleStreamIndex: 3,
      MediaStreams: [],
    };
    mockEpisodes.light = [light];
    mockEpisodes.full = undefined;
    const Page = await renderPage({
      Id: "series-1",
      Name: "A Show",
      Type: "Series",
    });
    await fireEvent.press(await screen.findByText(/play/i));
    expect(mockPlay).not.toHaveBeenCalled();

    mockEpisodes.light = [{ ...light, MediaSources: [source] }];
    mockEpisodes.full = mockEpisodes.light;
    await screen.rerender(<Page />);

    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockPlay).toHaveBeenCalledWith(
      expect.objectContaining({ Id: "episode-1" }),
      expect.objectContaining({ mediaSource: source, subtitleIndex: 3 }),
    );
  });

  test("draws a series' backdrop in the header", async () => {
    await renderPage({
      Id: "series-1",
      Name: "A Show",
      Type: "Series",
      BackdropImageTags: ["backdrop"],
    });

    await screen.findByText("A Show");
    expect(
      // The artwork is decoration: hidden from VoiceOver, so looked up with it.
      screen.getByTestId(
        /\/Items\/series-1\/Images\/Backdrop\?.*tag=backdrop/,
        {
          includeHiddenElements: true,
        },
      ),
    ).toBeTruthy();
  });
});
