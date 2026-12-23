import {
  downloadProgress,
  parseTimeLeft,
  requestDownloads,
  roundMinutesLeft,
  summarizeDownloads,
} from "./requestCard";
import {
  type DownloadingItem,
  type MediaInfo,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "./types";

const media = (overrides: Partial<MediaInfo> = {}): MediaInfo => ({
  id: 1,
  tmdbId: 1399,
  status: MediaStatus.PROCESSING,
  mediaType: MediaType.TV,
  ...overrides,
});

const request = (overrides: Partial<MediaRequest> = {}): MediaRequest =>
  ({
    id: 7,
    status: MediaRequestStatus.APPROVED,
    is4k: false,
    type: MediaType.TV,
    media: media(),
    seasons: [{ id: 1, seasonNumber: 2, status: MediaRequestStatus.APPROVED }],
    ...overrides,
  }) as MediaRequest;

const download = (seasonNumber: number, size = 100, sizeLeft = 40) =>
  ({
    size,
    sizeLeft,
    episode: {
      seasonNumber,
      episodeNumber: 1,
      absoluteEpisodeNumber: 1,
      id: 1,
    },
  }) as DownloadingItem;

// What Seerr's RequestCard draws under a request (AvailabilityBadge, then
// StatusBadge for the media).
describe("requestDownloads", () => {
  test("keeps the seasons this request asked for", () => {
    const items = [download(1), download(2)];
    expect(
      requestDownloads(request({ media: media({ downloadStatus: items }) })),
    ).toEqual([items[1]]);
  });

  test("keeps every download of a film", () => {
    const items = [{ size: 10, sizeLeft: 5 } as DownloadingItem];
    expect(
      requestDownloads(
        request({
          type: MediaType.MOVIE,
          seasons: [],
          media: media({ downloadStatus: items }),
        }),
      ),
    ).toEqual(items);
  });
});

describe("downloadProgress", () => {
  test("is the share already down, rounded", () => {
    expect(downloadProgress(download(1, 300, 100))).toBe(67);
  });

  test("is nothing while the size is not known yet", () => {
    expect(downloadProgress(download(1, 0, 0))).toBe(0);
  });
});

describe("summarizeDownloads", () => {
  const item = (overrides: Partial<DownloadingItem>) =>
    ({
      size: 100,
      sizeLeft: 38,
      timeLeft: "00:20:00",
      downloadId: "A",
      ...overrides,
    }) as DownloadingItem;
  const episode = (seasonNumber: number, episodeNumber: number) => ({
    seasonNumber,
    episodeNumber,
    absoluteEpisodeNumber: 0,
    id: episodeNumber,
  });

  test("is nothing without a download", () => {
    expect(summarizeDownloads([])).toBeUndefined();
  });

  test("says how much of a film is here and how long is left", () => {
    expect(summarizeDownloads([item({})])).toEqual({
      percent: 62,
      minutesLeft: 20,
      episode: undefined,
    });
  });

  // Sonarr lists a season in one download once for every episode in it.
  test("counts a season in one download once", () => {
    const big = item({ downloadId: "B", size: 300, sizeLeft: 0 });
    const pack = [1, 2, 3].map((n) => item({ episode: episode(2, n) }));
    expect(summarizeDownloads([...pack, big])?.percent).toBe(90);
    expect(summarizeDownloads(pack)?.episode).toBeUndefined();
  });

  test("waits for the slowest of several, and names a lone episode", () => {
    expect(
      summarizeDownloads([
        item({}),
        item({ downloadId: "B", timeLeft: "01:10:00" }),
      ])?.minutesLeft,
    ).toBe(70);
    expect(
      summarizeDownloads([item({ episode: episode(2, 5) })])?.episode,
    ).toEqual({ season: 2, episode: 5 });
  });

  test("gives no time while one of them has stalled", () => {
    const stalled = item({ downloadId: "B", timeLeft: "00:00:00" });
    expect(
      summarizeDownloads([item({}), stalled])?.minutesLeft,
    ).toBeUndefined();
    // One that is done holds nothing up.
    expect(
      summarizeDownloads([item({}), { ...stalled, sizeLeft: 0 }])?.minutesLeft,
    ).toBe(20);
  });

  test("reaches 100 only when everything is here", () => {
    expect(
      summarizeDownloads([item({ size: 1000, sizeLeft: 1 })])?.percent,
    ).toBe(99);
    expect(summarizeDownloads([item({ sizeLeft: 0 })])?.percent).toBe(100);
    expect(summarizeDownloads([item({ size: 0, sizeLeft: 0 })])?.percent).toBe(
      0,
    );
  });
});

describe("parseTimeLeft", () => {
  test.each([
    ["00:20:30", 20.5],
    ["01:02:00", 62],
    ["1.02:00:00", 1560],
    ["00:00:12.3456789", 0.2],
    ["00:00:00", undefined],
    ["", undefined],
    [undefined, undefined],
    [null, undefined],
  ])("%s", (text, minutes) => {
    expect(parseTimeLeft(text)).toBe(minutes);
  });
});

test("an estimate comes in steps that grow with it", () => {
  expect(
    [0.2, 7.4, 18, 58, 83, 170, 290].map((minutes) =>
      roundMinutesLeft(minutes),
    ),
  ).toEqual([1, 7, 20, 60, 80, 170, 300]);
});

// Seerr hands a Jellyfin user's avatar as a path on itself, served without a
// session (/avatarproxy), and a Gravatar or Plex one as a full address.
