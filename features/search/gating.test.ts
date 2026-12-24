import { MANHWA_REQUESTS_BUILT } from "@/constants/Manhwa";
import { manhwaRequestsOn, type SearchOffer, searchSections } from "./gating";
import { addRecent, removeRecent } from "./recent";

const offer = (overrides: Partial<SearchOffer> = {}): SearchOffer => ({
  seerr: false,
  manhwa: false,
  manhwaRequests: false,
  online: true,
  ...overrides,
});

describe("searchSections", () => {
  test("a plain Jellyfin shows Watch's results and nothing else", () => {
    expect(searchSections(offer())).toEqual({
      watch: true,
      read: false,
      scopes: ["all", "movies", "shows"],
      discover: false,
      addTitles: false,
      addManhwa: false,
      yourRequests: false,
      downloadsOnly: false,
    });
  });

  test("manhwa adds Read and the Manhwa chip", () => {
    const sections = searchSections(offer({ manhwa: true }));
    expect(sections.read).toBe(true);
    expect(sections.scopes).toEqual(["all", "movies", "shows", "manhwa"]);
    expect(sections.addManhwa).toBe(false);
    expect(sections.yourRequests).toBe(false);
  });

  test("Seerr adds Discover, Add and Your requests", () => {
    const sections = searchSections(offer({ seerr: true }));
    expect(sections.discover).toBe(true);
    expect(sections.addTitles).toBe(true);
    expect(sections.yourRequests).toBe(true);
    expect(sections.read).toBe(false);
  });

  test("an account that can request nothing keeps its library and its requests", () => {
    const sections = searchSections(offer({ seerr: true, libraryOnly: true }));
    expect(sections.discover).toBe(false);
    expect(sections.addTitles).toBe(false);
    expect(sections.yourRequests).toBe(true);
    expect(sections.watch).toBe(true);
  });

  test("manhwa requests need manhwa itself", () => {
    expect(searchSections(offer({ manhwaRequests: true })).addManhwa).toBe(
      false,
    );
    expect(
      searchSections(offer({ manhwa: true, manhwaRequests: true })).addManhwa,
    ).toBe(true);
  });

  test("offline, only downloads are searched", () => {
    const sections = searchSections(
      offer({
        online: false,
        seerr: true,
        manhwa: true,
        manhwaRequests: true,
      }),
    );
    expect(sections).toEqual({
      watch: false,
      read: false,
      scopes: [],
      discover: false,
      addTitles: false,
      addManhwa: false,
      yourRequests: false,
      downloadsOnly: true,
    });
  });
});

describe("manhwaRequestsOn", () => {
  const feature = {
    manhwaRequests: { api: 1, baseUrl: "https://h/manhwa-auth/v1/requests" },
  };

  test("needs both the server's flag and this build's flow", () => {
    expect(manhwaRequestsOn(feature, true)).toBe(true);
    expect(manhwaRequestsOn(feature, false)).toBe(false);
    expect(manhwaRequestsOn({}, true)).toBe(false);
    expect(manhwaRequestsOn(undefined, true)).toBe(false);
  });

  test("this build has the flow, so the server's flag decides", () => {
    expect(MANHWA_REQUESTS_BUILT).toBe(true);
    expect(manhwaRequestsOn(feature)).toBe(true);
    expect(manhwaRequestsOn({})).toBe(false);
  });
});

describe("recent searches", () => {
  test("newest first, each once, at most the limit", () => {
    let recent: string[] = [];
    recent = addRecent(recent, "dune", 3);
    recent = addRecent(recent, "  Severance  ", 3);
    recent = addRecent(recent, "DUNE", 3);
    expect(recent).toEqual(["DUNE", "Severance"]);
    recent = addRecent(recent, "a", 3);
    recent = addRecent(recent, "b", 3);
    expect(recent).toEqual(["b", "a", "DUNE"]);
  });

  test("blank text is not kept; one can be removed", () => {
    expect(addRecent(["x"], "  !  ")).toEqual(["x"]);
    expect(removeRecent(["x", "y"], "x")).toEqual(["y"]);
  });
});
