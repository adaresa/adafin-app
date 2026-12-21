import { QueryClient } from "@tanstack/react-query";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaSessionAtom,
  manhwaSourceAtom,
} from "@/features/manhwa/session/state";
import { store } from "@/utils/store";
import { markChaptersRead, markChapterUnread } from "./markChapters";
import { knownPlaces } from "./places";
import { progressQueue } from "./progressSync";

// The source follows the server's capabilities; here a test sets it.
const realGet = store.get;
const setSource = (source: unknown) => {
  store.get = ((atom: unknown) =>
    atom === manhwaSourceAtom
      ? source
      : realGet(atom as never)) as typeof store.get;
};

const scope = { serverKey: "https://media.example.com", userId: "user-1" };
const key = manhwaQueryKeys.chapters(scope.serverKey, scope.userId, "SERIES1");
const list: Chapter[] = [1, 2, 3].map((n) => ({
  id: `BOOK${n}`,
  number: String(n),
  numberSort: n,
  pagesCount: n === 1 ? 0 : 10,
}));

const setup = () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(key, list, { updatedAt: 1_000 });
  const read = () =>
    (queryClient.getQueryData<Chapter[]>(key) ?? [])
      .filter((chapter) => chapter.progress?.completed)
      .map((chapter) => chapter.id);
  return { target: { queryClient, scope, seriesId: "SERIES1" }, read };
};

afterEach(() => {
  for (const { id } of list) {
    progressQueue.drop(scope, id);
    knownPlaces.forget(scope, id);
  }
  store.set(manhwaSessionAtom, null);
  store.get = realGet;
});

test("chapters marked read wait in the queue as finished reads, the last one newest", async () => {
  const { target, read } = setup();
  await markChaptersRead(target, list.slice(0, 2));

  expect(read()).toEqual(["BOOK1", "BOOK2"]);
  const queued = progressQueue.pending();
  expect(queued.map((entry) => entry.bookId)).toEqual(["BOOK1", "BOOK2"]);
  // Even one whose pages the server could not count.
  for (const entry of queued) expect(entry.position).toBe(entry.pagesCount);
  expect(queued[0].position).toBeGreaterThan(0);
  expect(knownPlaces.all()).toEqual([
    expect.objectContaining({ bookId: "BOOK2", page: 10, pages: 10 }),
  ]);
});

test("marking unread drops the device's own read of the chapter", async () => {
  const { target, read } = setup();
  await markChaptersRead(target, [list[1]]);
  const markUnread = jest.fn(async () => {});
  store.set(manhwaSessionAtom, { access: { state: "unavailable" } } as never);
  setSource({ markUnread });

  await markChapterUnread(target, "BOOK2");

  expect(markUnread).toHaveBeenCalledWith(expect.anything(), "BOOK2");
  expect(read()).toEqual([]);
  expect(progressQueue.pending()).toEqual([]);
  expect(knownPlaces.all()).toEqual([]);
});

test("a chapter the server did not mark unread stays read", async () => {
  const { target, read } = setup();
  await markChaptersRead(target, [list[1]]);
  store.set(manhwaSessionAtom, { access: { state: "unavailable" } } as never);
  setSource({ markUnread: () => Promise.reject(new Error("offline")) });

  await expect(markChapterUnread(target, "BOOK2")).rejects.toThrow("offline");
  expect(read()).toEqual(["BOOK2"]);
  expect(progressQueue.pending()).toHaveLength(1);
});
