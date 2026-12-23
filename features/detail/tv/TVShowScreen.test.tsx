import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";
import type { TVOptionPage } from "@/utils/atoms/tvOptionModal";
import { TVShowScreen } from "./TVShowScreen";

const mockQueries = {
  item: undefined as BaseItemDto | null | undefined,
  allEpisodes: undefined as BaseItemDto[] | undefined,
  failed: false,
  retry: jest.fn(),
};
const mockPlay = jest.fn();
const mockPush = jest.fn();
const mockShowOptions = jest.fn();
const mockMark = jest.fn(async () => true);
const mockRequestMore = jest.fn();
const mockTarget = {
  target: undefined as BaseItemDto | undefined,
  settled: true,
};

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "show" }),
}));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/features/detail/useSeriesQueries", () => ({
  useSeriesQueries: () => mockQueries,
}));
jest.mock("@/features/detail/video/useShowPlayTarget", () => ({
  useShowPlayTarget: () => mockTarget,
}));
jest.mock("@/features/detail/video/useSeasonEpisodes", () => ({
  useSeasonEpisodes: () => ({
    seasons: [
      { Id: "s1", IndexNumber: 1, Name: "Season 1" },
      { Id: "s2", IndexNumber: 2, Name: "Season 2" },
    ],
    season: { Id: "s1", IndexNumber: 1, Name: "Season 1" },
    select: () => {},
    episodes: mockQueries.allEpisodes,
    state: "ready",
    refetch: () => {},
  }),
}));
jest.mock("@/features/detail/SeasonPicker", () => ({
  seasonIndexAtom: jest.requireActual("jotai").atom({}),
}));
jest.mock("@/features/seerr/useSeerrSeriesRequest", () => ({
  useSeerrSeriesRequest: () => mockRequestMore,
}));
jest.mock("@/hooks/usePlayMedia", () => ({ usePlayMedia: () => mockPlay }));
jest.mock("@/hooks/useMarkAsPlayed", () => ({
  useMarkItemsPlayed: () => mockMark,
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: () => {} }),
}));
jest.mock("@/hooks/useLeaveWhenGone", () => ({ useLeaveWhenGone: () => {} }));
jest.mock("@/hooks/useTVThemeMusic", () => ({ useTVThemeMusic: () => {} }));
jest.mock("@/hooks/useTVOptionModal", () => ({
  useTVOptionModal: () => ({ showOptions: mockShowOptions }),
}));
jest.mock("@/hooks/useTVSubtitleModal", () => ({
  useTVSubtitleModal: () => ({}),
}));
jest.mock("@/hooks/useShuffleQueue", () => ({
  playableQueueItems: (items: unknown[]) => items,
  useShuffleQueue: () => ({ startShuffle: () => {} }),
}));
jest.mock("@/features/syncplay/useSyncPlaySheet", () => ({
  useSyncPlaySheet: () => () => {},
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: false }),
}));
jest.mock("./TVDetailSections", () => ({ TVDetailSections: () => null }));

const RN = jest.requireActual("react-native");
Object.defineProperty(RN, "TVFocusGuideView", {
  value: RN.View,
  configurable: true,
});

const SHOW: BaseItemDto = { Id: "show", Type: "Series", Name: "Tidewater" };
const episode = (
  number: number,
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: `e${number}`,
  Name: `Part ${number}`,
  Type: "Episode",
  IndexNumber: number,
  ParentIndexNumber: 1,
  ...extra,
});

const renderPage = () =>
  render(<TVShowScreen />, { wrapper: JotaiQueryWrapper });
const openedPanel = () =>
  mockShowOptions.mock.calls[0]?.[0] as TVOptionPage<() => void>;
const rowNamed = (label: string) =>
  openedPanel().options.find((option) => option.label === label);

beforeEach(() => {
  jest.clearAllMocks();
  const episodes = [episode(1), episode(2)];
  Object.assign(mockQueries, {
    item: SHOW,
    allEpisodes: episodes,
    failed: false,
  });
  Object.assign(mockTarget, { target: episodes[1], settled: true });
});

test("Play starts the episode to watch next, from where it was left", async () => {
  mockTarget.target = episode(2, {
    UserData: { PlaybackPositionTicks: 500, Key: "", ItemId: "e2" },
  });
  await renderPage();

  const play = screen.getByRole("button", { name: "adafin.detail.resume_at" });
  expect(play.props.hasTVPreferredFocus).toBe(true);
  await fireEvent.press(play);

  expect(mockPlay).toHaveBeenCalledWith(
    expect.objectContaining({ itemId: "e2", playbackPositionTicks: 500 }),
    expect.anything(),
  );
});

// The focus would otherwise start on Favorite and jump once Play arrived.
test("Play holds the focus before its episode is known", async () => {
  Object.assign(mockTarget, { target: undefined, settled: false });
  await renderPage();

  const play = screen.getByRole("button", { name: "adafin.detail.play" });
  expect(play.props.hasTVPreferredFocus).toBe(true);
  await fireEvent.press(play);
  expect(mockPlay).not.toHaveBeenCalled();
});

test("a show with nothing to play starts on Favorite", async () => {
  mockTarget.target = undefined;
  await renderPage();

  expect(screen.queryByText("adafin.detail.play")).toBeNull();
  expect(
    screen.getByRole("button", { name: "adafin.detail.favorite_hint" }).props
      .hasTVPreferredFocus,
  ).toBe(true);
});

test("OK on an episode plays it; one without a file opens its page", async () => {
  mockQueries.allEpisodes = [
    episode(1),
    episode(2, { LocationType: "Virtual" }),
  ];
  // The row opens at the episode to watch next: here the first.
  mockTarget.target = mockQueries.allEpisodes[0];
  await renderPage();

  const cards = screen
    .getAllByRole("button")
    .filter(({ props }) => /Part/.test(props.accessibilityLabel ?? ""));
  await fireEvent.press(cards[0]);
  expect(mockPlay).toHaveBeenCalledTimes(1);
  await fireEvent.press(cards[1]);
  expect(mockPlay).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/items/page",
    params: { id: "e2" },
  });
});

test("More offers the show's requests and marks the season on screen", async () => {
  await renderPage();
  await fireEvent.press(screen.getByText("adafin.detail.more_action"));

  rowNamed("seerr.request_more")?.value();
  expect(mockRequestMore).toHaveBeenCalledTimes(1);
  rowNamed("adafin.detail.menu.season_played")?.value();
  expect(mockMark).toHaveBeenCalledWith(mockQueries.allEpisodes, true);
});

test("a show that did not load says so and offers another try", async () => {
  Object.assign(mockQueries, { item: undefined, failed: true });
  await renderPage();

  // Nothing else on the page can take the remote.
  expect(
    screen.getByRole("button", { name: "home.retry" }).props
      .hasTVPreferredFocus,
  ).toBe(true);
  await fireEvent.press(screen.getByText("home.retry"));
  expect(mockQueries.retry).toHaveBeenCalledTimes(1);
});
