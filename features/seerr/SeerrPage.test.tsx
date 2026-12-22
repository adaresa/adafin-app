import { fireEvent, render, screen } from "@testing-library/react-native";
import type React from "react";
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

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useSegments: () => mockSegments,
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: () => {} }),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    jest.requireActual("react").useEffect(() => callback?.(), [callback]);
  },
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);

const mockSeerrApi = {
  tvDetails: jest.fn(),
  tvRatings: jest.fn(),
  imageProxy: (path: string) => `proxy:${path}`,
};
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: mockSeerrApi,
    seerrUser: { id: 7, permissions: 32 },
    requestMedia: jest.fn(),
    refreshAfterRequest: jest.fn(),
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

  test("plays within the tab group the page was opened from", async () => {
    await renderPage();

    await fireEvent.press(await screen.findByText("common.play"));

    expect(appRouter.push).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(more)/series/[id]",
      params: { id: "jf-1" },
    });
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

  test("says so and offers to try again when the title cannot be read", async () => {
    mockSeerrApi.tvDetails.mockRejectedValue(new Error("offline"));
    await renderPage();

    expect(await screen.findByText("home.retry")).toBeTruthy();
  });
});
