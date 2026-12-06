import { fireEvent, render, screen } from "@testing-library/react-native";
import { RequestsScreen } from "./RequestsScreen";

const mockPush = jest.fn();
const mockOpenManhwa = jest.fn();
const mockExchange = jest.fn();
let mockSeerrApi: unknown;
let mockSeerr: Record<string, unknown>;
let mockManhwa: Record<string, unknown>;
let mockCatalog: Record<string, unknown>;
let mockStanding: { state: string; seriesId?: string };

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));
jest.mock("@/modules/pull-refresh", () => ({ PullRefreshControl: () => null }));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush, back: jest.fn() }),
}));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: mockSeerrApi }),
}));
jest.mock("./useSearchData", () => ({ useMyRequests: () => mockSeerr }));
jest.mock("./useRequestSheet", () => ({
  useRequestSheet: () => ({ open: jest.fn(), sheet: null }),
}));
// Seerr's row looks its title up on Seerr; its own look isn't this spec's.
jest.mock("./RequestRow", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    RequestRow: ({ request }: { request: { id: number } }) => (
      <Text>{`film ${request.id}`}</Text>
    ),
  };
});
jest.mock("@/features/manhwa/requests/queries", () => ({
  useManhwaRequests: () => mockManhwa,
  useManhwaCatalog: () => mockCatalog,
  useStanding: () => () => mockStanding,
  useCover: () => () => ({ uri: undefined, headers: undefined }),
}));
jest.mock("@/features/manhwa/requests/ManhwaRequestSheet", () => ({
  useManhwaRequestSheet: () => ({ open: mockOpenManhwa, sheet: null }),
}));

const seerrWith = (results: { id: number; createdAt: string }[]) => ({
  data: { pages: [{ results }] },
  isPending: false,
  isSuccess: true,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  refetch: jest.fn(),
  fetchNextPage: jest.fn(),
});

const catalogWith = (
  requests: { id: number; title: string; requestedAt: number; mine: boolean }[],
) => ({
  data: {
    library: [],
    requests: requests.map((entry) => ({ status: "queued", ...entry })),
  },
  isPending: false,
  isError: false,
  failureCount: 0,
  refetch: jest.fn(),
});

/** The server offers manhwa requests and the session is ready. */
const manhwaReady = () => ({
  base: "https://media.example.com/manhwa-requests/v1",
  offered: true,
  on: true,
  connecting: false,
  access: { state: "ready" },
  session: { exchange: mockExchange },
});
const NO_MANHWA = {
  base: undefined,
  offered: false,
  on: false,
  connecting: false,
  access: { state: "connecting" },
  session: null,
};

const FILM = { id: 1, createdAt: "2026-12-04T10:00:00Z" };
const SERIES = {
  id: 7,
  title: "A Series",
  requestedAt: Date.parse("2026-12-05T10:00:00Z") / 1000,
  mine: true,
};
const SOMEONE_ELSES = { ...SERIES, id: 8, title: "Not Mine", mine: false };

const shown = () =>
  screen
    .queryAllByText(/^(film \d+|A Series|Not Mine)$/)
    .map((node) => node.props.children);

beforeEach(() => {
  jest.clearAllMocks();
  mockSeerrApi = {};
  mockSeerr = seerrWith([FILM]);
  mockManhwa = manhwaReady();
  mockCatalog = catalogWith([SERIES, SOMEONE_ELSES]);
  mockStanding = { state: "requested" };
});

describe("RequestsScreen", () => {
  test("lists the user's manhwa requests beside Seerr's, newest first", async () => {
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["A Series", "film 1"]);
    expect(screen.getByText("adafin.search.requests_caption_all")).toBeTruthy();
    expect(
      screen.getByText("adafin.manhwa_requests.status.requested"),
    ).toBeTruthy();
  });

  test("a server without manhwa requests lists Seerr's alone, as before", async () => {
    mockManhwa = NO_MANHWA;
    mockCatalog = { ...catalogWith([]), data: undefined, isPending: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["film 1"]);
    expect(screen.getByText("adafin.search.requests_caption")).toBeTruthy();
  });

  test("a server whose request catalog is missing (404) lists Seerr's alone", async () => {
    mockCatalog = { ...catalogWith([]), data: undefined, isError: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["film 1"]);
    expect(screen.queryByText("adafin.search.requests_failed")).toBeNull();
  });

  test("without Seerr, the manhwa requests are the list", async () => {
    mockSeerrApi = undefined;
    mockSeerr = { ...seerrWith([]), data: undefined, isPending: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["A Series"]);
    expect(
      screen.getByText("adafin.search.requests_caption_manhwa"),
    ).toBeTruthy();
  });

  test("without Seerr, a failing manhwa catalog offers a retry", async () => {
    mockSeerrApi = undefined;
    mockSeerr = { ...seerrWith([]), data: undefined, isPending: true };
    mockCatalog = { ...catalogWith([]), data: undefined, isError: true };
    await render(<RequestsScreen />);
    expect(screen.getByText("adafin.search.requests_failed")).toBeTruthy();
    expect(screen.getByText("adafin.search.retry")).toBeTruthy();
  });

  test("without either service it says requests aren't set up", async () => {
    mockSeerrApi = undefined;
    mockManhwa = NO_MANHWA;
    await render(<RequestsScreen />);
    expect(
      screen.getByText("adafin.search.requests_unavailable_title"),
    ).toBeTruthy();
  });

  test("nothing requested yet names both kinds of title", async () => {
    mockSeerr = seerrWith([]);
    mockCatalog = catalogWith([SOMEONE_ELSES]);
    await render(<RequestsScreen />);
    expect(screen.getByText("adafin.search.requests_empty_title")).toBeTruthy();
    expect(
      screen.getByText("adafin.search.requests_empty_message_all"),
    ).toBeTruthy();
  });

  test("waits for the catalog's first answer before drawing Seerr's rows", async () => {
    mockCatalog = { ...catalogWith([]), data: undefined, isPending: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual([]);
  });

  test("a struggling catalog never holds Seerr's rows back past its first try", async () => {
    mockCatalog = {
      ...catalogWith([]),
      data: undefined,
      isPending: true,
      failureCount: 1,
    };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["film 1"]);
  });

  test("nor does a session still connecting", async () => {
    mockManhwa = { ...manhwaReady(), on: false, connecting: true };
    mockCatalog = { ...catalogWith([]), data: undefined, isPending: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["film 1"]);
  });

  test("a failed poll keeps the manhwa rows it already has", async () => {
    mockCatalog = { ...catalogWith([SERIES]), isError: true };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["A Series", "film 1"]);
  });

  test("a Seerr failure beside manhwa rows says so, with a retry", async () => {
    mockSeerr = {
      ...seerrWith([]),
      data: undefined,
      isSuccess: false,
      isError: true,
    };
    await render(<RequestsScreen />);
    expect(shown()).toEqual(["A Series"]);
    expect(
      screen.getByText("adafin.search.requests_seerr_failed"),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("adafin.search.retry"));
    expect(mockSeerr.refetch).toHaveBeenCalled();
  });

  test.each(["not_enabled", "unlinked", "denied"])(
    "a profile the server keeps out of manhwa (%s) has no manhwa side",
    async (state) => {
      mockSeerrApi = undefined;
      mockManhwa = {
        ...manhwaReady(),
        offered: false,
        on: false,
        access: { state },
      };
      mockCatalog = { ...catalogWith([]), data: undefined, isPending: true };
      await render(<RequestsScreen />);
      expect(
        screen.getByText("adafin.search.requests_unavailable_title"),
      ).toBeTruthy();
    },
  );

  test("an unavailable session's retry asks the session again", async () => {
    mockSeerrApi = undefined;
    mockManhwa = {
      ...manhwaReady(),
      on: false,
      access: { state: "unavailable" },
    };
    mockCatalog = { ...catalogWith([]), data: undefined, isPending: true };
    await render(<RequestsScreen />);
    fireEvent.press(screen.getByText("adafin.search.retry"));
    expect(mockExchange).toHaveBeenCalled();
    expect(mockCatalog.refetch).not.toHaveBeenCalled();
  });

  test("a series already in Read opens there", async () => {
    mockStanding = { state: "inLibrary", seriesId: "series-1" };
    await render(<RequestsScreen />);
    fireEvent.press(screen.getByTestId("manhwa-request-7"));
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ params: { seriesId: "series-1" } }),
    );
    expect(mockOpenManhwa).not.toHaveBeenCalled();
  });

  test("a series still on its way opens its request sheet", async () => {
    mockStanding = { state: "adding" };
    await render(<RequestsScreen />);
    fireEvent.press(screen.getByTestId("manhwa-request-7"));
    expect(mockOpenManhwa).toHaveBeenCalledWith({ id: 7, title: "A Series" });
  });
});
