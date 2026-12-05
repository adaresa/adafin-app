import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import type { HeroModel } from "./cards";
import { HomeHero } from "./HomeHero";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouterModule"),
  useIsFocused: () => true,
}));
jest.mock("@/features/syncplay/SyncPlayButton", () => ({
  SyncPlayButton: () => null,
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: () => {} }),
}));
jest.mock("@/features/manhwa/library/queries", () => ({
  useManhwaContext: () => ({ ready: false }),
}));
jest.mock("@/features/manhwa/downloads/useDownloadActions", () => ({
  useDownloadActions: () => ({ downloadMany: async () => {} }),
}));

const page = (name: string): HeroModel => ({
  key: name,
  image: {
    uri: `https://media.example.com/${name}.jpg`,
    aspect: 2 / 3,
    fit: "fill",
  },
  eyebrow: "Continue watching",
  title: name,
  kind: "movie",
  meta: "42 min left",
  action: {
    label: "Resume",
    icon: "play",
    run: { kind: "play", item: { Id: name, Type: "Movie" } },
  },
  entry: {
    source: "jellyfin",
    key: `jellyfin:${name}`,
    item: { Id: name, Type: "Movie" },
  } as HeroModel["entry"],
});

const renderHero = (pages: HeroModel[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HomeHero
        pages={pages}
        favoriteSeriesIds={new Set()}
        onAction={() => {}}
        header={<Text>Header</Text>}
      />
    </QueryClientProvider>,
  );

describe("The paging hero", () => {
  // The header and the dots used to be drawn by every page, so they slid
  // away with the artwork on a swipe.
  test("draws its header once, over the pages rather than in them", async () => {
    await renderHero([page("First"), page("Second")]);

    const pages = screen.getByLabelText("adafin.home.featured");
    expect(within(pages).getByText("First")).toBeTruthy();
    expect(within(pages).queryByText("Header")).toBeNull();
    expect(screen.getAllByText("Header")).toHaveLength(1);
  });

  test("draws one set of dots, outside the pages", async () => {
    await renderHero([page("First"), page("Second")]);

    const pages = screen.getByLabelText("adafin.home.featured");
    expect(within(pages).queryByLabelText("1 / 2")).toBeNull();
    expect(screen.getAllByLabelText("1 / 2")).toHaveLength(1);
  });

  test("has no dots with a single page", async () => {
    await renderHero([page("Only")]);

    expect(screen.queryByLabelText("1 / 1")).toBeNull();
  });
});
