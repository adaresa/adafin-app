import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";
import {
  applyHides,
  ContinueHideStore,
  hideOf,
  hideRequestBody,
  isHidden,
} from "./continueHides";
import type { HomeEntry, JellyfinEntry, ManhwaEntry } from "./feed";

const T = Date.parse("2026-12-01T20:00:00Z");
const MIN = 60_000;
const SCOPE = { server: "https://media.example.com", userId: "user-1" };

const episode = (
  id: string,
  activityAt: number | undefined,
): JellyfinEntry => ({
  source: "jellyfin",
  key: `jellyfin:${id}`,
  titleKey: "jellyfin:show-1",
  item: { Id: id, Type: "Episode", SeriesId: "show-1" } as BaseItemDto,
  activityAt,
});

const chapter = (activityAt: number): ManhwaEntry => ({
  source: "manhwa",
  key: "manhwa:B52",
  titleKey: "manhwa:S1",
  series: { id: "S1" } as LibrarySeries,
  activityAt,
});

const memoryStorage = (): KeyValueStorage => {
  const data = new Map<string, string>();
  return {
    getString: (key) => data.get(key),
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
};

describe("isHidden", () => {
  test("hides the title while nothing new happens in it", () => {
    const hide = hideOf(episode("e4", T), T + MIN);
    expect(isHidden(hide, episode("e4", T))).toBe(true);
  });

  test("a hidden show comes back once you watch further", () => {
    const hide = hideOf(episode("e4", T), T + MIN);
    // The next episode, played after the hide.
    expect(isHidden(hide, episode("e5", T + 30 * MIN))).toBe(false);
  });

  test("a hidden series comes back once you read further", () => {
    const hide = hideOf(chapter(T), T + MIN);
    expect(isHidden(hide, chapter(T))).toBe(true);
    expect(isHidden(hide, chapter(T + 2 * MIN))).toBe(false);
  });

  test("only covers its own title", () => {
    const hide = hideOf(episode("e4", T), T + MIN);
    expect(isHidden(hide, chapter(T))).toBe(false);
  });

  test("without a known activity, the moment of the hide stands in", () => {
    const hide = hideOf(episode("e4", undefined), T);
    expect(isHidden(hide, episode("e4", T - MIN))).toBe(true);
    expect(isHidden(hide, episode("e5", T + MIN))).toBe(false);
  });

  test("an entry with no activity time stays hidden while its unit is the same", () => {
    const hide = hideOf(episode("e4", undefined), T);
    expect(isHidden(hide, episode("e4", undefined))).toBe(true);
    expect(isHidden(hide, episode("e5", undefined))).toBe(false);
  });
});

test("applyHides leaves out only the hidden titles", () => {
  const entries: HomeEntry[] = [episode("e4", T), chapter(T)];
  const hides = [hideOf(chapter(T), T + MIN)];
  expect(applyHides(entries, hides).map((entry) => entry.key)).toEqual([
    "jellyfin:e4",
  ]);
});

test("the server's hide call gets the title, the unit and the activity", () => {
  expect(hideRequestBody(hideOf(episode("e4", T), T + MIN))).toEqual({
    titleKey: "jellyfin:show-1",
    key: "jellyfin:e4",
    activityAt: new Date(T).toISOString(),
  });
});

describe("ContinueHideStore", () => {
  test("keeps hides per server and user, on disk", () => {
    const storage = memoryStorage();
    const store = new ContinueHideStore(storage, "hides");
    store.hide(SCOPE, hideOf(episode("e4", T), T));
    expect(store.list(SCOPE)).toHaveLength(1);
    expect(store.list({ ...SCOPE, userId: "user-2" })).toHaveLength(0);
    expect(
      store.list({ ...SCOPE, server: "https://other.example.com" }),
    ).toHaveLength(0);
    expect(new ContinueHideStore(storage, "hides").list(SCOPE)).toHaveLength(1);
  });

  test("hiding a title again replaces its record", () => {
    const store = new ContinueHideStore(memoryStorage(), "hides");
    store.hide(SCOPE, hideOf(episode("e4", T), T));
    store.hide(SCOPE, hideOf(episode("e5", T + MIN), T + 2 * MIN));
    expect(store.list(SCOPE)).toEqual([
      hideOf(episode("e5", T + MIN), T + 2 * MIN),
    ]);
  });

  test("unhide puts a title back", () => {
    const store = new ContinueHideStore(memoryStorage(), "hides");
    store.hide(SCOPE, hideOf(episode("e4", T), T));
    store.unhide(SCOPE, "jellyfin:show-1");
    expect(store.list(SCOPE)).toEqual([]);
  });

  test("keeps the newest hides past its limit", () => {
    const store = new ContinueHideStore(memoryStorage(), "hides", 1);
    store.hide(SCOPE, hideOf(episode("e4", T), T));
    store.hide(SCOPE, hideOf(chapter(T), T + MIN));
    expect(store.list(SCOPE).map((hide) => hide.titleKey)).toEqual([
      "manhwa:S1",
    ]);
  });

  test("skips unreadable records and tells its listeners", () => {
    const storage = memoryStorage();
    storage.set(
      "hides",
      JSON.stringify({ [`${SCOPE.server}|${SCOPE.userId}`]: [{ x: 1 }] }),
    );
    const store = new ContinueHideStore(storage, "hides");
    expect(store.list(SCOPE)).toEqual([]);
    const listener = jest.fn();
    store.subscribe(listener);
    store.hide(SCOPE, hideOf(chapter(T), T));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
