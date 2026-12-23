import { type VideoMenuContext, videoMenuEntries } from "./menu";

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

  test("keeps one order: show, season, request, watchlist, session", () => {
    expect(
      videoMenuEntries({
        ...base,
        item: {
          Type: "Episode",
          SeriesId: "s1",
        },
        seasonEpisodes: [{ UserData: {} }],
        watchlists: true,
        hideRemoteSession: false,
      }),
    ).toEqual(["series", "seasonPlayed", "watchlist", "remoteSession"]);
    expect(
      videoMenuEntries({
        ...base,
        item: { Type: "Series" },
        seasonEpisodes: [{ UserData: {} }],
        seerrRequest: true,
        watchlists: true,
        hideRemoteSession: false,
      }),
    ).toEqual(["seasonPlayed", "requestMore", "watchlist", "remoteSession"]);
  });
});
