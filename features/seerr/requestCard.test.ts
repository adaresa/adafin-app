import { downloadProgress, requestDownloads } from "./requestCard";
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

// Seerr hands a Jellyfin user's avatar as a path on itself, served without a
// session (/avatarproxy), and a Gravatar or Plex one as a full address.
