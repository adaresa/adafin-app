import { render, screen } from "@testing-library/react-native";
import {
  type DownloadingItem,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import { RequestRow } from "./RequestRow";

let mockDetails: Record<string, unknown>;
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: undefined, seerrRegion: "US" }),
}));
jest.mock("./useSearchData", () => ({
  useSeerrDetails: () => ({ data: mockDetails }),
}));

const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const film = (
  status: MediaStatus,
  downloadStatus: Partial<DownloadingItem>[] = [],
) =>
  ({
    id: 1,
    type: MediaType.MOVIE,
    status: MediaRequestStatus.APPROVED,
    is4k: false,
    media: { tmdbId: 5, status, downloadStatus },
  }) as unknown as MediaRequest;

const DOWNLOAD = {
  size: 100,
  sizeLeft: 38,
  timeLeft: "00:20:00",
  downloadId: "A",
};

const draw = (request: MediaRequest) =>
  render(<RequestRow request={request} onOpen={jest.fn()} />);

beforeEach(() => {
  mockDetails = { title: "A Film", releaseDate: "2026-06-01" };
});

test("a request that is downloading says how far it is", async () => {
  await draw(film(MediaStatus.PROCESSING, [DOWNLOAD]));
  expect(screen.getByText("adafin.search.percent")).toBeTruthy();
  expect(
    screen.getByText("adafin.media.kind_movie · adafin.search.about_left"),
  ).toBeTruthy();
  expect(screen.queryByText("adafin.search.status.approved")).toBeNull();
  expect(
    screen.getByLabelText(/percent_downloaded, adafin.search.about_left$/),
  ).toBeTruthy();
});

test("a film that is here says so, whatever better copy comes in", async () => {
  await draw(film(MediaStatus.AVAILABLE, [DOWNLOAD]));
  expect(screen.getByText("adafin.search.status.available")).toBeTruthy();
  expect(screen.queryByText("adafin.search.percent")).toBeNull();
});

test("a film that isn't out yet gives its date", async () => {
  mockDetails = {
    ...mockDetails,
    releases: {
      results: [
        {
          iso_3166_1: "US",
          release_dates: [{ type: 4, release_date: dayFromNow(40) }],
        },
      ],
    },
  };
  await draw(film(MediaStatus.PROCESSING));
  expect(screen.getByText("adafin.coming_up.movie_on")).toBeTruthy();
  // The date is the news: no badge beside it, though it is still read out.
  expect(screen.queryByText("adafin.search.status.approved")).toBeNull();
  expect(screen.getByLabelText(/status.approved, .*movie_on$/)).toBeTruthy();
});

test("a download that is all here drops its percentage", async () => {
  await draw(film(MediaStatus.PROCESSING, [{ ...DOWNLOAD, sizeLeft: 0 }]));
  expect(
    screen.getByText("adafin.media.kind_movie · adafin.search.almost_ready"),
  ).toBeTruthy();
  expect(screen.queryByText("adafin.search.percent")).toBeNull();
});

test("without either it stays as it was", async () => {
  await draw(film(MediaStatus.PROCESSING));
  expect(screen.getByText("adafin.media.kind_movie · 2026")).toBeTruthy();
});
