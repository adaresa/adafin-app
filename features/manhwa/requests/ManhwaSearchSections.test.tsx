import { fireEvent, render, screen } from "@testing-library/react-native";
import { ManhwaAddSection } from "./ManhwaAddSection";
import { ManhwaGenreShelf } from "./ManhwaSearchSections";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));
jest.mock("@/design/components/CardImage", () => ({
  CardImage: () => null,
  useAdmittedSource: () => ({ source: undefined }),
}));

const mockPush = jest.fn();
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));

let mockGenres: Record<string, unknown> = {};
let mockRequests = { on: true, connecting: false };
let mockSearch: Record<string, unknown> = {};
jest.mock("./queries", () => ({
  searchable: (text: string) => text.trim().length >= 2,
  useManhwaRequests: () => mockRequests,
  useManhwaSearch: () => mockSearch,
  useManhwaGenres: () => mockGenres,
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

const A_SERIES = {
  id: 4,
  title: "A Series",
  description: "",
  genres: [],
  author: "",
  status: "",
  chapters: 0,
  tracked: false,
};

/** A search with A Series in so far and these sources' states. */
const partial = (sources: string[]) => ({
  ...settled,
  data: { ...settled.data, items: [A_SERIES], loading: true, sources },
});

const marks = () =>
  screen.queryAllByTestId(/^source-/).map((mark) => mark.props.testID);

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

  test("results so far show while the rest of the search goes on", async () => {
    mockSearch = partial(["loading", "failed", "done", "loading"]);
    await renderSection("series");
    expect(screen.getByText("A Series")).toBeTruthy();
    // The failed one is read out too: its mark differs from the others by
    // shape as well as colour.
    expect(
      screen.getByLabelText(
        "adafin.manhwa_requests.still_searching adafin.manhwa_requests.some_failed",
      ),
    ).toBeTruthy();
    // Answered first, then searching, then failed, whatever order the server
    // lists them in, so a mark only ever turns from one kind to the next.
    expect(marks()).toEqual([
      "source-done",
      "source-loading",
      "source-loading",
      "source-failed",
    ]);
    expect(screen.queryByText("adafin.manhwa_requests.searching")).toBeNull();
  });

  test("a search of one part shows its progress without marks", async () => {
    mockSearch = partial(["loading"]);
    await renderSection("series");
    expect(
      screen.getByLabelText("adafin.manhwa_requests.still_searching"),
    ).toBeTruthy();
    expect(marks()).toEqual([]);
  });

  test("a search that stopped polling shows no progress, whatever it last said", async () => {
    mockSearch = { ...partial(["done", "loading"]), stalled: true };
    await renderSection("series");
    expect(marks()).toEqual([]);
    expect(
      screen.getByText("adafin.manhwa_requests.search_problem.unavailable"),
    ).toBeTruthy();
  });

  test("the last query's progress isn't shown for the new one", async () => {
    mockSearch = { ...partial(["done", "loading"]), isPlaceholderData: true };
    await renderSection("series two");
    expect(marks()).toEqual([]);
    expect(screen.getByText("adafin.manhwa_requests.searching")).toBeTruthy();
  });

  test("nothing left searching shows no progress", async () => {
    // Every part answered; the server hasn't marked the search done yet.
    mockSearch = partial(["done", "failed"]);
    await renderSection("series");
    expect(marks()).toEqual([]);
    expect(
      screen.queryByLabelText(/adafin\.manhwa_requests\.still_searching/),
    ).toBeNull();
    expect(screen.getByText("adafin.manhwa_requests.searching")).toBeTruthy();
  });

  test("a finished search with nothing says no results", async () => {
    await renderSection("series");
    expect(screen.getByText("adafin.manhwa_requests.no_results")).toBeTruthy();
    expect(screen.queryAllByTestId(/^source-/)).toHaveLength(0);
  });
});

describe("ManhwaGenreShelf", () => {
  const answered = {
    isError: false,
    isPending: false,
    isFetching: false,
    stalled: false,
  };
  beforeEach(() => {
    mockRequests = { on: true, connecting: false };
  });

  test("a genre opens its manhwa", async () => {
    mockGenres = {
      ...answered,
      data: { genres: [{ name: "Romance", count: 9, cover: 4 }] },
    };
    await render(<ManhwaGenreShelf />);
    await fireEvent.press(screen.getByLabelText("Romance"));
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { mode: "popular", genre: "Romance" },
      }),
    );
  });

  test("a server without genres shows nothing", async () => {
    mockGenres = { ...answered, isError: true };
    await render(<ManhwaGenreShelf />);
    expect(screen.toJSON()).toBeNull();
  });
});
