import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  type KnownPlace,
  KnownPlaces,
  newestBySeries,
  placeFromEntry,
  withNewestPlace,
} from "./knownPlaces";
import type { KeyValueStorage } from "./progressQueue";

const SCOPE = { serverKey: "https://media.example.com", userId: "user-1" };
const T = Date.parse("2026-12-01T20:00:00Z");
const MIN = 60_000;

const series = (extra: Partial<LibrarySeries> = {}): LibrarySeries => ({
  id: "S1",
  title: "Tidebound",
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 60,
  read: 51,
  newChapters: [],
  lastReadAt: new Date(T).toISOString(),
  resume: { bookId: "B52", number: "52", page: 8, pages: 17 },
  progressUnavailable: false,
  ...extra,
});

const place = (extra: Partial<KnownPlace> = {}): KnownPlace => ({
  ...SCOPE,
  seriesId: "S1",
  bookId: "B52",
  number: "52",
  page: 13,
  pages: 17,
  at: T + 5 * MIN,
  ...extra,
});

const memoryStorage = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getString: (key) => data.get(key),
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
};

describe("withNewestPlace", () => {
  // The reported bug: the card said "9 pages left" (page 8) from the bridge
  // library while the reader, with its own newer read, opened at page 13.
  test("a newer read on the device moves the card to its page", () => {
    const shown = withNewestPlace(series(), place());
    expect(shown.resume).toEqual({
      bookId: "B52",
      number: "52",
      page: 13,
      pages: 17,
    });
    expect(shown.lastReadAt).toBe(new Date(T + 5 * MIN).toISOString());
  });

  test("a newer read on the server wins over the device's", () => {
    const shown = withNewestPlace(
      series({ lastReadAt: new Date(T + 10 * MIN).toISOString() }),
      place(),
    );
    expect(shown.resume?.page).toBe(8);
  });

  test("a tie goes to the device, as in the reader", () => {
    const shown = withNewestPlace(series(), place({ at: T }));
    expect(shown.resume?.page).toBe(13);
  });

  test("a series never read on the server takes the device's place", () => {
    const shown = withNewestPlace(
      series({ lastReadAt: undefined, resume: null }),
      place({ bookId: "B1", number: "1", page: 3 }),
    );
    expect(shown.resume).toEqual({
      bookId: "B1",
      number: "1",
      page: 3,
      pages: 17,
    });
  });

  test("a chapter read further than the library knows keeps its number", () => {
    const shown = withNewestPlace(
      series(),
      place({ bookId: "B53", number: undefined, page: 2 }),
    );
    expect(shown.resume?.bookId).toBe("B53");
    // Unknown here: the card falls back to the series' wording.
    expect(shown.resume?.number).toBe("");
  });

  test("a finished chapter moves on to the next one when it is known", () => {
    const shown = withNewestPlace(series(), place({ page: 17 }), () => ({
      bookId: "B53",
      number: "53",
      pages: 20,
    }));
    expect(shown.resume).toEqual({
      bookId: "B53",
      number: "53",
      page: 1,
      pages: 20,
    });
  });

  test("a finished chapter the library still offers shows as finished", () => {
    const shown = withNewestPlace(series(), place({ page: 17 }));
    expect(shown.resume).toEqual({
      bookId: "B52",
      number: "52",
      page: 17,
      pages: 17,
    });
  });

  test("a finished chapter leaves a library target already past it", () => {
    const shown = withNewestPlace(
      series({ resume: { bookId: "B53", number: "53", page: 1, pages: 20 } }),
      place({ page: 17 }),
    );
    expect(shown.resume?.bookId).toBe("B53");
  });

  // M15: Continue stayed on an older chapter after a later one was finished
  // here, when the series' chapter list was not in the cache.
  describe("a finished chapter without the chapter list cached", () => {
    const lagging = () =>
      series({ resume: { bookId: "B51", number: "51", page: 3, pages: 18 } });

    test("moves on to the next chapter the reader kept with the place", () => {
      const shown = withNewestPlace(
        lagging(),
        place({
          page: 17,
          next: { bookId: "B53", number: "53", pages: 20 },
        }),
        () => undefined,
      );
      expect(shown.resume).toEqual({
        bookId: "B53",
        number: "53",
        page: 1,
        pages: 20,
      });
    });

    test("shows the finished chapter, never the library's older one", () => {
      const shown = withNewestPlace(lagging(), place({ page: 17 }));
      expect(shown.resume).toEqual({
        bookId: "B52",
        number: "52",
        page: 17,
        pages: 17,
      });
      expect(shown.lastReadAt).toBe(new Date(T + 5 * MIN).toISOString());
    });

    test("the cached chapter list still wins over the kept next chapter", () => {
      const shown = withNewestPlace(
        lagging(),
        place({ page: 17, next: { bookId: "B53", number: "53", pages: 20 } }),
        () => ({ bookId: "B53b", number: "52.5", pages: 6 }),
      );
      expect(shown.resume?.bookId).toBe("B53b");
    });
  });

  test("another series' place changes nothing", () => {
    const original = series();
    expect(withNewestPlace(original, place({ seriesId: "S2" }))).toBe(original);
  });
});

describe("newestBySeries", () => {
  test("keeps the newest place of each series for the account", () => {
    const places = newestBySeries(
      [
        place({ at: T, page: 4 }),
        place({ at: T + MIN, page: 9 }),
        place({ seriesId: "S2", at: T }),
        place({ userId: "someone-else", at: T + 9 * MIN }),
      ],
      SCOPE,
    );
    expect(places.get("S1")?.page).toBe(9);
    expect(places.get("S2")).toBeDefined();
    expect(places.size).toBe(2);
  });

  test("a newer read of the same chapter keeps the next chapter it knew", () => {
    const next = { bookId: "B53", number: "53", pages: 20 };
    const places = newestBySeries(
      [place({ at: T, page: 4, next }), place({ at: T + MIN, page: 17 })],
      SCOPE,
    );
    expect(places.get("S1")).toMatchObject({ page: 17, next });
  });

  test("a queued read without a number borrows one from the same chapter", () => {
    const places = newestBySeries(
      [place({ at: T }), place({ at: T + MIN, number: undefined, page: 15 })],
      SCOPE,
    );
    expect(places.get("S1")).toMatchObject({ page: 15, number: "52" });
  });
});

test("a queued read becomes a place", () => {
  expect(
    placeFromEntry({
      ...SCOPE,
      bookId: "B52",
      seriesId: "S1",
      position: 13,
      pagesCount: 17,
      modified: new Date(T).toISOString(),
      href: "13.jpg",
      mediaType: "image/jpeg",
    }),
  ).toEqual({
    ...SCOPE,
    seriesId: "S1",
    bookId: "B52",
    page: 13,
    pages: 17,
    at: T,
  });
});

describe("KnownPlaces", () => {
  test("keeps one place per series, the newest, on disk", () => {
    const storage = memoryStorage();
    const store = new KnownPlaces(storage, "places");
    store.remember(place({ at: T, page: 4 }));
    store.remember(place({ at: T + MIN, page: 9 }));
    // An older read arriving late does not replace a newer one.
    store.remember(place({ at: T - MIN, page: 2 }));
    expect(store.all()).toHaveLength(1);
    expect(store.all()[0].page).toBe(9);
    expect(new KnownPlaces(storage, "places").all()[0].page).toBe(9);
  });

  test("drops the oldest places past its limit", () => {
    const store = new KnownPlaces(memoryStorage(), "places", 2);
    store.remember(place({ seriesId: "A", at: T }));
    store.remember(place({ seriesId: "B", at: T + MIN }));
    store.remember(place({ seriesId: "C", at: T + 2 * MIN }));
    expect(store.all().map((known) => known.seriesId)).toEqual(["C", "B"]);
  });

  test("keeps a place's next chapter on disk, and drops a malformed one", () => {
    const storage = memoryStorage();
    const next = { bookId: "B53", number: "53", pages: 20 };
    new KnownPlaces(storage, "places").remember(place({ next }));
    expect(new KnownPlaces(storage, "places").all()[0].next).toEqual(next);
    storage.set(
      "places",
      JSON.stringify([place({ next: { bookId: 5 } as never })]),
    );
    expect(new KnownPlaces(storage, "places").all()).toHaveLength(0);
  });

  test("tells its listeners, and skips unreadable entries", () => {
    const storage = memoryStorage();
    storage.set("places", JSON.stringify([{ nope: true }, place()]));
    const store = new KnownPlaces(storage, "places");
    expect(store.all()).toHaveLength(1);
    const listener = jest.fn();
    store.subscribe(listener);
    store.remember(place({ seriesId: "S2" }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.version).toBe(1);
  });
});
