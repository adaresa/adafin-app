import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type React from "react";
import { Alert, StyleSheet } from "react-native";
import "@/augmentations";
import Page from "@/app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/seerr/page";
import { MediaType, type TvDetails } from "@/features/seerr/types";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { appRouter } from "@/test-utils/stubModules";

// The route of a "Request more" arrival: lightweight params, with no
// overview nor votes of their own, and the tab group the series page sat in.
let mockSegments = ["(auth)", "(tabs)", "(more)"];
const mockParams = {
  id: "2190",
  mediaType: MediaType.TV,
  mediaTitle: "South Park",
  releaseYear: "1997",
  posterSrc: "",
  autoRequest: "true",
};

const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useSegments: () => mockSegments,
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: mockSetOptions }),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    jest.requireActual("react").useEffect(() => callback?.(), [callback]);
  },
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);

const mockRefreshAfterRequest = () => {
  const queryClient = jest
    .requireActual<typeof import("@tanstack/react-query")>(
      "@tanstack/react-query",
    )
    .useQueryClient();
  const { touchedByRequest } =
    jest.requireActual<typeof import("./queries")>("./queries");
  return (title?: { mediaType: string; mediaId: number }) =>
    queryClient.invalidateQueries({
      predicate: (query) => touchedByRequest(title)(query.queryKey),
    });
};
const mockSeerrApi = {
  tvDetails: jest.fn(),
  tvRatings: jest.fn(),
  deleteRequest: jest.fn(),
  imageProxy: (path: string) => `proxy:${path}`,
};
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: mockSeerrApi,
    seerrUser: { id: 7, permissions: 32 },
    requestMedia: jest.fn(),
    // As the real one, so the page's own key is what is tested.
    refreshAfterRequest: mockRefreshAfterRequest(),
    getTitle: jest.requireActual("@/features/seerr/media").titleOf,
    getYear: jest.requireActual("@/features/seerr/media").yearOf,
    getMediaType: jest.requireActual("@/features/seerr/media").mediaTypeOf,
  }),
}));
// The offer rule is covered in its own specs; here the page simply offers.
let mockOffer = {
  hasAdvancedRequestPermission: false,
  requestMore: true,
  offersRequest: true,
  isSettingsLoading: false,
};
jest.mock("@/features/seerr/useSeerrRequestOffer", () => ({
  useSeerrRequestOffer: () => mockOffer,
}));

// Everything around what is under test: the page chrome, the season table,
// the modals. The overview and the ratings stay real — they are the test.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useAnimatedRef: () => ({ current: null }),
  useScrollViewOffset: () => ({ value: 0 }),
}));
jest.mock("@/components/ParallaxPage", () => ({
  ParallaxScrollContext: jest.requireActual("react").createContext(null),
}));
const mockPresentRequestModal = jest.fn();
jest.mock("@/features/seerr/RequestModal", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: React.forwardRef((_props: unknown, ref: React.Ref<unknown>) => {
      React.useImperativeHandle(ref, () => ({
        present: mockPresentRequestModal,
      }));
      return null;
    }),
  };
});
jest.mock("@/features/detail/SeerrSeasons", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/features/seerr/DetailFacts", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/features/seerr/Cast", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/features/seerr/useAwaitTitleAction", () => ({
  useAwaitTitleAction: () => undefined,
}));
jest.mock("@/features/seerr/ReportIssueSheet", () => ({
  ReportIssueSheet: () => null,
}));
// The TV page reaches native modules through the TV focus chain; this spec
// renders the phone page only.
jest.mock("@/features/seerr/tv", () => ({ TVSeerrPage: () => null }));

const DETAILS = {
  id: 2190,
  name: "South Park",
  firstAirDate: "1997-08-13",
  overview: "Follows four boys in a small Colorado town.",
  voteAverage: 8.5,
  voteCount: 1200,
  mediaInfo: { id: 44, jellyfinMediaId: "jf-1", requests: [] },
  externalIds: {},
  keywords: [],
  seasons: [],
} as unknown as TvDetails;

const renderPage = async () => {
  const tree = () => (
    <QueryWrapper>
      <Page />
    </QueryWrapper>
  );
  return { tree, view: await render(tree()) };
};

beforeEach(() => {
  mockSegments = ["(auth)", "(tabs)", "(more)"];
  mockOffer = {
    hasAdvancedRequestPermission: false,
    requestMore: true,
    offersRequest: true,
    isSettingsLoading: false,
  };
  mockPresentRequestModal.mockReset();
  mockSeerrApi.tvDetails.mockResolvedValue(DETAILS);
  mockSeerrApi.tvRatings.mockResolvedValue({});
});

describe("Seerr page on a lightweight Request-more arrival", () => {
  test("renders the fetched overview and TMDB rating the params never carried", async () => {
    await renderPage();

    // Neither the overview nor the votes came with the route: both are the
    // details answer's, or the page would say nothing at all.
    expect(
      await screen.findByText("Follows four boys in a small Colorado town."),
    ).toBeTruthy();
    expect(await screen.findByText("85%")).toBeTruthy();
  });

  test.each([
    ["a title you could ask for", undefined, 1],
    ["one you can watch", "jf-1", 0],
  ])(
    "a trailer is offered for %s",
    async (_title, jellyfinMediaId, offered) => {
      mockSeerrApi.tvDetails.mockResolvedValue({
        ...DETAILS,
        mediaInfo: { id: 44, jellyfinMediaId, requests: [] },
        relatedVideos: [{ type: "Trailer", url: "https://example.com/t" }],
      } as unknown as TvDetails);
      await renderPage();

      await screen.findByText("Follows four boys in a small Colorado town.");
      expect(screen.queryAllByText("seerr.trailer")).toHaveLength(offered);
    },
  );

  test("plays within the tab group the page was opened from", async () => {
    await renderPage();

    await fireEvent.press(await screen.findByText("common.play"));

    expect(appRouter.push).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(more)/series/[id]",
      params: { id: "jf-1" },
    });
  });

  // Without it the text scrolls under the clock on a clear bar.
  test("shades the bar and names the title in it as the page scrolls", async () => {
    await renderPage();
    let page = await screen.findByText(
      "Follows four boys in a small Colorado town.",
    );
    while (page.type !== "RCTScrollView" && page.parent) page = page.parent;

    await fireEvent.scroll(page, {
      nativeEvent: { contentOffset: { y: 200 } },
    });

    const bar = mockSetOptions.mock.lastCall[0];
    expect(bar.title).toBe("South Park");
    await render(bar.headerBackground());
    expect(
      StyleSheet.flatten(screen.getByTestId("header-shade").props.style),
    ).toMatchObject({ opacity: 1 });
  });

  // The provisional offer reads the specials off until /settings/public
  // answers; settling on it would latch a false and never open the picker.
  test("holds the auto request while the public settings answer is still out", async () => {
    mockOffer = {
      ...mockOffer,
      offersRequest: false,
      isSettingsLoading: true,
    };
    const { tree, view } = await renderPage();
    await screen.findByText("Follows four boys in a small Colorado town.");
    expect(mockPresentRequestModal).not.toHaveBeenCalled();

    mockOffer = {
      ...mockOffer,
      offersRequest: true,
      isSettingsLoading: false,
    };
    await view.rerender(tree());
    expect(mockPresentRequestModal).toHaveBeenCalledTimes(1);
  });

  // A request could only be taken back from the sheet: the page showed none of it.
  test("shows where the title stands, and lets the person take their request back", async () => {
    mockOffer = { ...mockOffer, offersRequest: false };
    mockSeerrApi.tvDetails.mockResolvedValue({
      ...DETAILS,
      mediaInfo: {
        id: 44,
        status: 2,
        requests: [{ id: 9, status: 1, requestedBy: { id: 7 } }],
      },
    });
    await renderPage();

    expect(
      await screen.findByText("adafin.search.status.requested"),
    ).toBeTruthy();
    expect(screen.getByText("adafin.search.cancel_request")).toBeTruthy();
    // Not one who may answer requests.
    expect(screen.queryByText("seerr.approve")).toBeNull();
  });

  test("shows the request gone once it is cancelled", async () => {
    mockOffer = { ...mockOffer, offersRequest: false };
    mockSeerrApi.tvDetails.mockResolvedValue({
      ...DETAILS,
      mediaInfo: {
        id: 44,
        status: 2,
        requests: [{ id: 9, status: 1, requestedBy: { id: 7 } }],
      },
    });
    mockSeerrApi.deleteRequest.mockImplementation(async () => {
      mockSeerrApi.tvDetails.mockResolvedValue({
        ...DETAILS,
        mediaInfo: undefined,
      });
    });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderPage();

    await fireEvent.press(
      await screen.findByText("adafin.search.cancel_request"),
    );
    const confirm = alert.mock.calls[0][2]?.find(
      (button) => button.style === "destructive",
    );
    await act(async () => confirm?.onPress?.());

    expect(mockSeerrApi.deleteRequest).toHaveBeenCalledWith(9);
    await waitFor(() =>
      expect(screen.queryByText("adafin.search.status.requested")).toBeNull(),
    );
    expect(screen.queryByText("adafin.search.cancel_request")).toBeNull();
  });

  test("says so and offers to try again when the title cannot be read", async () => {
    mockSeerrApi.tvDetails.mockRejectedValue(new Error("offline"));
    await renderPage();

    expect(await screen.findByText("home.retry")).toBeTruthy();
  });
});
