import { render, screen } from "@testing-library/react-native";
import { ManhwaAddSection } from "./ManhwaSearchSections";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));

let mockRequests = { on: true, connecting: false };
let mockSearch: Record<string, unknown> = {};
jest.mock("./queries", () => ({
  searchable: (text: string) => text.trim().length >= 2,
  useManhwaRequests: () => mockRequests,
  useManhwaSearch: () => mockSearch,
  useStanding: () => () => ({ state: "none" }),
  useCover: () => () => ({ uri: undefined, headers: undefined }),
}));

const settled = {
  data: {
    items: [],
    more: false,
    loading: false,
    unavailable: false,
    sources: [],
  },
  isError: false,
  isPending: false,
  isFetching: false,
  isPlaceholderData: false,
  stalled: false,
};

const renderSection = (query: string) =>
  render(<ManhwaAddSection query={query} first onOpen={() => {}} />);

describe("ManhwaAddSection", () => {
  beforeEach(() => {
    mockRequests = { on: true, connecting: false };
    mockSearch = settled;
  });

  test("one letter asks for more instead of waiting forever", async () => {
    mockSearch = { ...settled, data: undefined, isPending: true };
    await renderSection("a");
    expect(screen.getByText("adafin.manhwa_requests.min_query")).toBeTruthy();
  });

  test("a session that can't be used says so instead of searching", async () => {
    mockRequests = { on: false, connecting: false };
    mockSearch = { ...settled, data: undefined, isPending: true };
    await renderSection("series");
    expect(
      screen.getByText("adafin.manhwa_requests.search_problem.unavailable"),
    ).toBeTruthy();
  });

  test("a search that stopped polling says so", async () => {
    mockSearch = {
      ...settled,
      data: { ...settled.data, loading: true },
      stalled: true,
    };
    await renderSection("series");
    expect(
      screen.getByText("adafin.manhwa_requests.search_problem.unavailable"),
    ).toBeTruthy();
  });

  test("results so far show while the other sources still search", async () => {
    mockSearch = {
      ...settled,
      data: {
        ...settled.data,
        items: [
          {
            id: 4,
            title: "A Series",
            description: "",
            genres: [],
            author: "",
            status: "",
            chapters: 0,
            tracked: false,
          },
        ],
        loading: true,
        sources: ["done", "failed", "loading", "loading"],
      },
    };
    await renderSection("series");
    expect(screen.getByText("A Series")).toBeTruthy();
    expect(
      screen.getByLabelText("adafin.manhwa_requests.still_searching"),
    ).toBeTruthy();
    expect(screen.getAllByTestId("source-loading")).toHaveLength(2);
    expect(screen.getAllByTestId("source-done")).toHaveLength(1);
    expect(screen.queryByText("adafin.manhwa_requests.searching")).toBeNull();
  });

  test("a finished search with nothing says no results", async () => {
    await renderSection("series");
    expect(screen.getByText("adafin.manhwa_requests.no_results")).toBeTruthy();
    expect(screen.queryAllByTestId(/^source-/)).toHaveLength(0);
  });
});
