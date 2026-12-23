import { render, screen } from "@testing-library/react-native";
import {
  type MediaInfo,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import { RequestSheet } from "./RequestSheet";

let mockDetails: Record<string, unknown>;
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));
jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: jest.requireActual("react-native").View,
}));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrUser: { id: 3, permissions: 0 }, seerrRegion: "US" }),
}));
jest.mock("@/features/seerr/useSeerrRequestOffer", () => ({
  useSeerrRequestOffer: () => ({ canRequest: false, requestMore: false }),
}));
jest.mock("@/features/seerr/useSeerrSeasonRequest", () => ({
  useSeerrSeasonRequest: () => ({ seasons: [], rows: [], selected: [] }),
}));
jest.mock("./useSearchData", () => ({
  useSeerrDetails: () => ({ data: mockDetails, dataUpdatedAt: 1 }),
}));

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const show = (firstSeason: MediaStatus, media: Partial<MediaInfo> = {}) => ({
  name: "A Show",
  nextEpisodeToAir: { airDate: inDays(5), seasonNumber: 2, episodeNumber: 1 },
  mediaInfo: {
    status: MediaStatus.PROCESSING,
    seasons: [{ seasonNumber: 1, status: firstSeason }],
    requests: [
      {
        id: 1,
        status: MediaRequestStatus.APPROVED,
        seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }],
      },
    ],
    ...media,
  },
});

const open = () =>
  render(
    <RequestSheet
      target={{ mediaType: MediaType.TV, id: 9, title: "A Show" }}
      onClose={jest.fn()}
      onOpenInLibrary={jest.fn()}
      onMoreDetails={jest.fn()}
    />,
  );

test("a download says how far it is, and nothing says merely approved", async () => {
  mockDetails = show(MediaStatus.PROCESSING, {
    downloadStatus: [
      { size: 100, sizeLeft: 38, timeLeft: "00:20:00", downloadId: "A" },
    ] as never,
  });
  await open();
  expect(screen.getByText("adafin.search.downloading")).toBeTruthy();
  expect(
    screen.getByText(
      "adafin.search.percent_downloaded · adafin.search.about_left",
    ),
  ).toBeTruthy();
  expect(screen.queryByText("adafin.search.status.approved")).toBeNull();
  expect(screen.queryByText("adafin.search.status_line.approved")).toBeNull();
});

test("a season still to start waits for its date", async () => {
  mockDetails = show(MediaStatus.AVAILABLE);
  await open();
  expect(screen.getByText("adafin.search.coming")).toBeTruthy();
  expect(screen.getByText("adafin.coming_up.fetched_then")).toBeTruthy();
});

test("but not while an earlier season is being fetched", async () => {
  mockDetails = show(MediaStatus.PROCESSING);
  await open();
  expect(screen.getByText("adafin.search.status.approved")).toBeTruthy();
  expect(screen.getByText("adafin.search.status_line.approved")).toBeTruthy();
});
