import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import {
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import { localDayKey } from "@/utils/upcomingEpisodes";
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

// The local day: in UTC it is tomorrow already for part of every evening.
const inDays = (days: number) =>
  localDayKey(new Date(Date.now() + days * 86_400_000));
const episodeOn = (day: string) => ({
  name: "A Show",
  nextEpisodeToAir: { airDate: day, seasonNumber: 1, episodeNumber: 4 },
});
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const KEY = ["coming-up", "seerr", "https://seerr.example.com", 3, "US"];
const renderLine = (client: QueryClient) =>
  renderHook(() => useComingUp(true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
const complete = (client: QueryClient) =>
  client.getQueryData<{ complete: boolean }>(KEY)?.complete;

describe("useComingUp", () => {
  const day = inDays(3);
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({
      data: { results: [ask(MOVIE, 1), ask(TV, 2, { seasons: [1] })] },
    });
    mockMovie.mockRejectedValue(new Error("500"));
    mockTv.mockResolvedValue(episodeOn(day));
  });

  test("one title Seerr can't tell about doesn't hide the others", async () => {
    const client = newClient();
    const { result } = await renderLine(client);
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0]).toEqual({
      key: "tv:2",
      title: "A Show",
      release: { kind: "episode", day, season: 1, episode: 4 },
    });
    expect(mockGet.mock.calls[0][1].params.requestedBy).toBe(3);
    expect(complete(client)).toBe(false);
  });

  // It is on disk for the next launch: a hiccup must not empty Home's line.
  test("what Seerr said before stays while it can't tell", async () => {
    const client = newClient();
    const before = {
      key: "tv:2",
      title: "A Show",
      release: { kind: "episode", day, season: 1, episode: 4 },
    };
    client.setQueryData(
      KEY,
      { titles: [before], complete: true },
      { updatedAt: 1 },
    );
    mockTv.mockRejectedValue(new Error("500"));
    const { result } = await renderLine(client);
    await waitFor(() => expect(complete(client)).toBe(false));
    expect(result.current).toEqual([before]);
  });

  test("a complete answer isn't asked for again", async () => {
    mockMovie.mockResolvedValue({ title: "A Film" });
    const client = newClient();
    const first = await renderLine(client);
    await waitFor(() => expect(first.result.current).toHaveLength(1));
    expect(complete(client)).toBe(true);
    await renderLine(client);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  test("coming back after midnight reads the day anew", async () => {
    const film = (days: number) => ({
      key: `movie:${days}`,
      title: "A Film",
      release: { kind: "movie", day: inDays(days) },
    });
    const client = newClient();
    client.setQueryData(KEY, { titles: [film(1), film(15)], complete: true });
    const { result, rerender } = await renderLine(client);
    expect(result.current).toEqual([film(1)]);
    const tomorrow = Date.now() + 86_400_000;
    const later = [film(1), film(15)];
    jest.useFakeTimers({ now: tomorrow, advanceTimers: true });
    await rerender(undefined);
    jest.useRealTimers();
    expect(result.current).toEqual(later);
  });
});
