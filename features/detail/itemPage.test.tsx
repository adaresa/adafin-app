// Spec for app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/items/page.tsx,
// here because Expo Router turns every file under app/ into a route.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";

type Answer = {
  data?: BaseItemDto | null;
  isError?: boolean;
  isFetching?: boolean;
};
let mockAnswer: Answer = {};
let mockOffline: string | undefined;
const mockRefetch = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "movie-1", offline: mockOffline }),
}));
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("@/hooks/useItemQuery", () => ({
  useItemQuery: () => ({
    isError: false,
    isFetching: false,
    isLoading: false,
    refetch: mockRefetch,
    ...mockAnswer,
  }),
}));
jest.mock("@/features/detail/video/DetailItemContent", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    DetailItemContent: ({ item }: { item?: BaseItemDto | null }) => (
      <Text>{item?.Name ?? "nothing yet"}</Text>
    ),
  };
});

const renderPage = async (answer: Answer) => {
  mockAnswer = answer;
  const Page =
    require("@/app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/items/page").default;
  await render(<Page />);
};
const FAILED = "item_card.could_not_load_item";

beforeEach(() => {
  mockOffline = undefined;
  mockRefetch.mockClear();
});

describe("The item page", () => {
  test("offers a retry when the item could not be loaded", async () => {
    await renderPage({ isError: true });

    expect(screen.getByText(FAILED)).toBeTruthy();
    await fireEvent.press(screen.getByText("home.retry"));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  // It was a skeleton that never ended.
  test("says so when the server no longer has the item", async () => {
    await renderPage({ data: null });

    expect(screen.getByText(FAILED)).toBeTruthy();
  });

  test("waits while the first answer is on its way", async () => {
    await renderPage({ data: null, isFetching: true });

    expect(screen.queryByText(FAILED)).toBeNull();
  });

  test("keeps the page it drew when a refresh fails", async () => {
    await renderPage({
      data: { Id: "movie-1", Name: "A Film" },
      isError: true,
    });

    expect(screen.getByText("A Film")).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});
