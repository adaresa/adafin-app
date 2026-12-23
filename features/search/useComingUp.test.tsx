import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import {
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import {
  type ComingUpTitle,
  soonest,
  titlesToAsk,
  useComingUp,
} from "./useComingUp";

const mockGet = jest.fn();
const mockMovie = jest.fn();
const mockTv = jest.fn();
const mockApi = {
  axios: { get: mockGet, defaults: { baseURL: "https://seerr.example.com" } },
  movieDetails: mockMovie,
  tvDetails: mockTv,
};
// Pulls the whole sign-in, native modules included, into this spec.
jest.mock("@/hooks/useServerVersion", () => ({ useServerVersion: () => "" }));
jest.mock("@/features/seerr/useSeerr", () => ({
  Endpoints: { API_V1: "/api/v1", REQUEST: "/request" },
  useSeerr: () => ({
    seerrApi: mockApi,
    seerrUser: { id: 3 },
    seerrRegion: "US",
  }),
}));

const ask = (
  type: MediaType,
  tmdbId: number,
  overrides: {
    status?: MediaRequestStatus;
    media?: MediaStatus;
    seasons?: number[];
  } = {},
) =>
  ({
    id: tmdbId,
    type,
    is4k: false,
    status: overrides.status ?? MediaRequestStatus.APPROVED,
    media: { tmdbId, status: overrides.media ?? MediaStatus.PROCESSING },
    seasons: (overrides.seasons ?? []).map((seasonNumber) => ({
      seasonNumber,
    })),
  }) as unknown as MediaRequest;

const { MOVIE, TV } = MediaType;
const now = new Date(2026, 11, 23, 12);

describe("titlesToAsk", () => {
  test("leaves out films that are here and requests that came to nothing", () => {
    expect(
      titlesToAsk([
        ask(MOVIE, 1),
        ask(MOVIE, 2, { media: MediaStatus.AVAILABLE }),
        ask(MOVIE, 3, { status: MediaRequestStatus.DECLINED }),
        // A show that is here can still have episodes to come.
        ask(TV, 4, { media: MediaStatus.AVAILABLE, seasons: [1] }),
      ]).map((title) => title.tmdbId),
    ).toEqual([1, 4]);
  });

  test("asks about a show once, for every season asked for", () => {
    expect(
      titlesToAsk([
        ask(TV, 4, { seasons: [1] }),
        ask(TV, 4, { seasons: [1, 2] }),
      ]),
    ).toEqual([{ mediaType: TV, tmdbId: 4, seasons: [1, 2] }]);
  });
});

test("soonest keeps today to two weeks on, in order", () => {
  const on = (day: string): ComingUpTitle => ({
    key: day,
    title: day,
    release: { kind: "movie", day },
  });
  expect(
    soonest(
      [on("2027-01-07"), on("2027-01-06"), on("2026-12-22"), on("2026-12-23")],
      now,
    ).map((title) => title.key),
  ).toEqual(["2026-12-23", "2027-01-06"]);
  expect(soonest(undefined, now)).toEqual([]);
});

test("one title Seerr can't tell about doesn't hide the others", async () => {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  mockGet.mockResolvedValue({
    data: { results: [ask(MOVIE, 1), ask(TV, 2, { seasons: [1] })] },
  });
  mockMovie.mockRejectedValue(new Error("500"));
  mockTv.mockResolvedValue({
    name: "A Show",
    nextEpisodeToAir: { airDate: day, seasonNumber: 1, episodeNumber: 4 },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const { result } = await renderHook(() => useComingUp(true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current).toHaveLength(1));
  expect(result.current[0]).toEqual({
    key: "tv:2",
    title: "A Show",
    release: { kind: "episode", day, season: 1, episode: 4 },
  });
  expect(mockGet.mock.calls[0][1].params.requestedBy).toBe(3);
  client.clear();
});
