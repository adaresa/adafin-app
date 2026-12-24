import AxiosMockAdapter from "axios-mock-adapter";
import {
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import { relayAt } from "./relay.web";
import {
  endSeerrSession,
  SeerrApi,
  seerrLapsesAtom,
  seerrUserAtom,
} from "./SeerrApi";

jest.mock("./relay", () => {
  let relay: unknown;
  return {
    get seerrRelay() {
      relay ??= jest
        .requireActual("./relay.web")
        .relayAt("https://tv.example/jellyfin");
      return relay;
    },
  };
});

const fetched = jest.fn(() => Promise.resolve({}));

beforeEach(() => {
  storage.clearAll();
  storage.set("token", "abc");
  fetched.mockClear();
  global.fetch = fetched as never;
});

describe("Seerr in a browser", () => {
  test("is asked through the server, as the person it was made for", async () => {
    const api = new SeerrApi("https://seerr.example", {}, "admin-key");
    const wire = new AxiosMockAdapter(api.axios);
    wire.onAny().reply(200, { id: 7 });

    await api.movieDetails(7);
    // Someone else signs in: a call still to come must not go out as them.
    storage.set("token", "def");
    await api.movieDetails(7);

    const [first, second] = wire.history.get;
    expect(api.axios.getUri(first)).toBe(
      "https://tv.example/jellyfin/adafin/v1/seerr/api/v1/movie/7",
    );
    expect(first.headers?.Authorization).toBe('MediaBrowser Token="abc"');
    expect(second.headers?.Authorization).toBe('MediaBrowser Token="abc"');
    expect(first.headers?.["X-Api-Key"]).toBeUndefined();
  });

  test("still gives pictures from Seerr's own address", () => {
    const api = new SeerrApi("https://seerr.example").withImageCache();
    expect(api.imageProxy("/a.jpg", "w342")).toBe(
      "https://seerr.example/imageproxy/tmdb/t/p/w342/a.jpg",
    );
  });

  test("drops the session it keeps when the app forgets Seerr", () => {
    storage.setAny(SEERR_USER_STORAGE_KEY, { id: 7 });
    storage.setAny(SEERR_COOKIES_STORAGE_KEY, []);
    endSeerrSession();
    expect(storage.getString(SEERR_USER_STORAGE_KEY)).toBeUndefined();
    expect(fetched).toHaveBeenCalledWith(
      `${relayAt("https://tv.example/jellyfin").baseUrl}/session`,
      { method: "DELETE", keepalive: true },
    );
  });

  // No cookie at all is a 401 to Seerr, a session it dropped a 403.
  test.each([401, 403])(
    "is signed in to again once its session has ended (%i)",
    async (status) => {
      const before = store.get(seerrLapsesAtom);
      store.set(seerrUserAtom, { id: 7 } as never);
      const api = new SeerrApi("https://seerr.example");
      new AxiosMockAdapter(api.axios).onAny().reply(status, {});
      await expect(api.movieDetails(7)).rejects.toThrow();
      expect(store.get(seerrUserAtom)).toBeUndefined();
      expect(store.get(seerrLapsesAtom)).toBe(before + 1);
      // The next sign-in may have set its cookie already.
      expect(fetched).not.toHaveBeenCalled();
    },
  );

  test.each([401, 403])(
    "keeps the next person signed in when the last one's call is refused late (%i)",
    async (status) => {
      const sam = { id: 8 } as never;
      store.set(seerrUserAtom, { id: 7 } as never);
      const api = new SeerrApi("https://seerr.example");
      new AxiosMockAdapter(api.axios).onAny().reply(() => {
        endSeerrSession();
        fetched.mockClear();
        storage.setAny(SEERR_USER_STORAGE_KEY, sam);
        store.set(seerrUserAtom, sam);
        storage.set("token", "def");
        return [status, {}];
      });
      await expect(api.movieDetails(7)).rejects.toThrow();
      // Nor does a call the last one's page still makes.
      await expect(api.movieDetails(7)).rejects.toThrow();
      expect(store.get(seerrUserAtom)).toBe(sam);
      expect(storage.get(SEERR_USER_STORAGE_KEY)).toEqual(sam);
      expect(fetched).not.toHaveBeenCalled();
    },
  );
});
