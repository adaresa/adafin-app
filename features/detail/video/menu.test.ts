import { trailerUrl, type VideoMenuContext, videoMenuEntries } from "./menu";

const base: VideoMenuContext = {
  item: { Type: "Movie" },
  offline: false,
  // Most of these are about the other entries.
  hideRemoteSession: true,
  watchlists: false,
  remotePlayable: true,
};

describe("videoMenuEntries", () => {
  test("a plain film online has nothing beyond its playback choices", () => {
    expect(videoMenuEntries(base)).toEqual([]);
  });

  test("offers the trailer when the item has one", () => {
    const item: VideoMenuContext["item"] = {
      Type: "Movie",
      RemoteTrailers: [{ Url: "https://example.com/t" }],
    };
    expect(videoMenuEntries({ ...base, item })).toEqual(["trailer"]);
    // Offline there is no way to open it.
    expect(videoMenuEntries({ ...base, item, offline: true })).toEqual([]);
  });

  test("an episode goes to its show", () => {
    expect(
      videoMenuEntries({ ...base, item: { Type: "Episode", SeriesId: "s1" } }),
    ).toEqual(["series"]);
  });

  test("marks the season on screen watched, or unwatched once it all is", () => {
    expect(
      videoMenuEntries({
        ...base,
        item: { Type: "Series" },
        seasonEpisodes: [{ UserData: { Played: true } }, { UserData: {} }],
      }),
    ).toEqual(["seasonPlayed"]);
    expect(
      videoMenuEntries({
        ...base,
        item: { Type: "Series" },
        seasonEpisodes: [{ UserData: { Played: true } }],
      }),
    ).toEqual(["seasonUnplayed"]);
  });

  test("shuffles from two playable episodes, offline too", () => {
    const series = { ...base, item: { Type: "Series" as const } };
    expect(videoMenuEntries({ ...series, shuffleCount: 1 })).toEqual([]);
    expect(
      videoMenuEntries({ ...series, offline: true, shuffleCount: 2 }),
    ).toEqual(["shuffle"]);
  });

  test("offers watchlists only with Streamystats, online", () => {
    expect(videoMenuEntries({ ...base, watchlists: true })).toEqual([
      "watchlist",
    ]);
    expect(
      videoMenuEntries({ ...base, watchlists: true, offline: true }),
    ).toEqual([]);
  });

  test("asks Seerr for more seasons of a show it can request, online", () => {
    const show = { ...base, item: { Type: "Series" as const } };
    expect(videoMenuEntries({ ...show, seerrRequest: true })).toEqual([
      "requestMore",
    ]);
    expect(videoMenuEntries({ ...show, seerrRequest: false })).toEqual([]);
    expect(
      videoMenuEntries({ ...show, seerrRequest: true, offline: true }),
    ).toEqual([]);
    // A film's page has nothing more to ask for.
    expect(videoMenuEntries({ ...base, seerrRequest: true })).toEqual([]);
  });

  test("offers another device, online, to everyone who keeps the button", () => {
    const kept = { ...base, hideRemoteSession: false };
    expect(videoMenuEntries(kept)).toEqual(["remoteSession"]);
    expect(videoMenuEntries({ ...kept, offline: true })).toEqual([]);
    expect(videoMenuEntries({ ...kept, remotePlayable: false })).toEqual([]);
    expect(videoMenuEntries(base)).toEqual([]);
  });

  test("offers watching together online", () => {
    expect(videoMenuEntries({ ...base, watchTogether: true })).toEqual([
      "watchTogether",
    ]);
    expect(
      videoMenuEntries({ ...base, watchTogether: true, offline: true }),
    ).toEqual([]);
  });

  test("offers the file's details last, online and once they are known", () => {
    const known = { ...base, hideRemoteSession: false, fileDetails: true };
    expect(videoMenuEntries(known)).toEqual(["remoteSession", "fileDetails"]);
    expect(videoMenuEntries({ ...known, offline: true })).toEqual([]);
  });

  test("keeps one order: trailer, show, season, shuffle, request, watchlist, session", () => {
    expect(
      videoMenuEntries({
        ...base,
        item: {
          Type: "Episode",
          SeriesId: "s1",
          RemoteTrailers: [{ Url: "https://example.com/t" }],
        },
        seasonEpisodes: [{ UserData: {} }],
        shuffleCount: 3,
        watchlists: true,
        hideRemoteSession: false,
      }),
    ).toEqual([
      "trailer",
      "series",
      "seasonPlayed",
      "shuffle",
      "watchlist",
      "remoteSession",
    ]);
    expect(
      videoMenuEntries({
        ...base,
        item: { Type: "Series", RemoteTrailers: [{ Url: "https://e.com/t" }] },
        seasonEpisodes: [{ UserData: {} }],
        shuffleCount: 3,
        seerrRequest: true,
        watchlists: true,
        hideRemoteSession: false,
      }),
    ).toEqual([
      "trailer",
      "seasonPlayed",
      "shuffle",
      "requestMore",
      "watchlist",
      "remoteSession",
    ]);
  });
});

describe("trailerUrl", () => {
  test("is the first trailer with a link", () => {
    expect(
      trailerUrl({
        RemoteTrailers: [{ Name: "no link" }, { Url: "https://example.com/2" }],
      }),
    ).toBe("https://example.com/2");
    expect(trailerUrl({})).toBeUndefined();
  });
});
