import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ManhwaHttpError } from "@/features/manhwa/session/transport";
import { ManhwaRequestSheet } from "./ManhwaRequestSheet";
import type { TitleStanding } from "./state";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));

const mockMutate = jest.fn();
let mockStanding: TitleStanding = { state: "none" };
let mockSent = false;
// The request went out at 100; the catalog was last read at mockCatalogAt.
let mockCatalogAt = 50;
const described = {
  data: {
    item: {
      id: 4,
      title: "A Series",
      description: "A story.",
      genres: ["Romance"],
      author: "A Writer",
      status: "ONGOING",
      chapters: 40,
      tracked: false,
    },
    loading: false,
  },
};
let mockDetails: Record<string, unknown> = described;
let mockOn = true;
jest.mock("./queries", () => ({
  useManhwaRequests: () => ({ on: mockOn }),
  useManhwaCatalog: () => ({ dataUpdatedAt: mockCatalogAt }),
  useManhwaDetails: () => mockDetails,
  useSendManhwaRequest: () => ({
    mutate: mockMutate,
    isPending: false,
    isSuccess: mockSent,
    submittedAt: mockSent ? 100 : 0,
  }),
  useStanding: () => () => mockStanding,
  useCover: () => () => ({ uri: undefined, headers: undefined }),
}));

const renderSheet = (onOpenSeries = jest.fn()) =>
  render(
    <ManhwaRequestSheet
      target={{ id: 4, title: "A Series" }}
      onClose={() => {}}
      onOpenSeries={onOpenSeries}
    />,
  );

describe("ManhwaRequestSheet", () => {
  beforeEach(() => {
    mockMutate.mockReset();
    mockStanding = { state: "none" };
    mockSent = false;
    mockCatalogAt = 50;
    mockDetails = described;
    mockOn = true;
  });

  test("shows the result's title at once while the description loads", async () => {
    mockDetails = { data: { loading: true }, isPending: false };
    await renderSheet();
    expect(screen.getByText("A Series")).toBeTruthy();
    expect(
      screen.getByText("adafin.manhwa_requests.loading_description"),
    ).toBeTruthy();
    mockDetails = described;
    await screen.rerender(
      <ManhwaRequestSheet
        target={{ id: 4, title: "A Series" }}
        onClose={() => {}}
        onOpenSeries={jest.fn()}
      />,
    );
    expect(screen.getByText("A story.")).toBeTruthy();
    expect(
      screen.queryByText("adafin.manhwa_requests.loading_description"),
    ).toBeNull();
  });

  test("stops saying the description loads once details aren't asked for", async () => {
    // Never fetched: the session went before details were asked for.
    mockOn = false;
    mockDetails = { isPending: true, isLoading: false };
    await renderSheet();
    expect(screen.getByText("A Series")).toBeTruthy();
    expect(
      screen.queryByText("adafin.manhwa_requests.loading_description"),
    ).toBeNull();
  });

  test("requests the title and says when the server refuses for the day", async () => {
    await renderSheet();
    expect(
      screen.getByText(
        "A Writer · adafin.manhwa_requests.series_status.ongoing · adafin.search.chapter_count · Romance",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("adafin.search.request_title"));
    expect(mockMutate).toHaveBeenCalledWith(4, expect.anything());
    const { onError } = mockMutate.mock.calls[0][1];
    await act(() => onError(new ManhwaHttpError(429)));
    expect(
      screen.getByText("adafin.manhwa_requests.problem.limit"),
    ).toBeTruthy();
  });

  test("a sent request shows as requested before the catalog catches up", async () => {
    mockSent = true;
    await renderSheet();
    expect(
      screen.getByText("adafin.manhwa_requests.status.requested"),
    ).toBeTruthy();
    expect(screen.queryByLabelText("adafin.search.request_title")).toBeNull();
  });

  test("a failed request sent again can't be sent twice before the catalog catches up", async () => {
    mockStanding = { state: "failed" };
    mockSent = true;
    await renderSheet();
    expect(
      screen.getByText("adafin.manhwa_requests.status.requested"),
    ).toBeTruthy();
    expect(screen.queryByLabelText("adafin.search.request_title")).toBeNull();
  });

  test("once the catalog is read again, it decides", async () => {
    mockStanding = { state: "failed" };
    mockSent = true;
    mockCatalogAt = 200;
    await renderSheet();
    expect(
      screen.getByText("adafin.manhwa_requests.request_again"),
    ).toBeTruthy();
  });

  test("a series in the library opens in Read", async () => {
    mockStanding = { state: "inLibrary", seriesId: "abc" };
    const open = jest.fn();
    await renderSheet(open);
    await fireEvent.press(
      screen.getByText("adafin.manhwa_requests.open_series"),
    );
    expect(open).toHaveBeenCalledWith("abc");
  });
});
