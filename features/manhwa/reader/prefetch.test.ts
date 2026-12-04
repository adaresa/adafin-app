import { QueryClient } from "@tanstack/react-query";
import { Limiter } from "@/features/manhwa/session/limiter";
import type { ManhwaSession } from "@/features/manhwa/session/ManhwaSession";
import { api1Source } from "@/features/manhwa/source/api1";
import { prefetchChapterStart } from "./prefetch";

const KOMGA = "https://media.example.com/manhwa/api/v1";
const PAGE_LIST = [1, 2, 3, 4].map((number) => ({
  number,
  fileName: `${number}.jpg`,
  mediaType: "image/jpeg",
}));

const setup = (requestJson = jest.fn().mockResolvedValue(PAGE_LIST)) => {
  const queryClient = new QueryClient();
  const session = { requestJson } as unknown as ManhwaSession;
  const fetchToCache = jest.fn().mockResolvedValue(true);
  const source = api1Source(
    {
      api: 1,
      exchangeUrl: "https://media.example.com/manhwa-auth/native/exchange",
      libraryUrl: "https://media.example.com/manhwa-auth/v1/library",
      komgaUrl: KOMGA,
      offline: true,
      maxConcurrentRequests: 4,
    },
    () => "device",
  );
  const context = { session, source, server: "s", userId: "u" };
  return { queryClient, requestJson, fetchToCache, context };
};

afterEach(() => jest.useRealTimers());

test("loads the chapter's page list, then the page it opens at, at normal priority", async () => {
  const { queryClient, requestJson, fetchToCache, context } = setup();
  const limiter = new Limiter(4);
  const run = jest.spyOn(limiter, "run");

  await prefetchChapterStart({
    queryClient,
    context,
    bookId: "BOOK1",
    page: 3,
    fetchToCache,
    limiter,
  });

  expect(requestJson).toHaveBeenCalledTimes(1);
  expect(requestJson.mock.calls[0][0]).toBe(`${KOMGA}/books/BOOK1/pages`);
  expect(fetchToCache.mock.calls).toEqual([[`${KOMGA}/books/BOOK1/pages/3`]]);
  expect(run.mock.calls[0][1]).toMatchObject({ priority: "normal" });
  // The reader finds the list in the cache.
  expect(
    queryClient.getQueryData(["adafin-manhwa", "s", "u", "pages", "BOOK1"]),
  ).toHaveLength(4);
  queryClient.clear();
});

test("without a page, or past the end, it loads the first or the last page", async () => {
  const { queryClient, fetchToCache, context } = setup();

  await prefetchChapterStart({
    queryClient,
    context,
    bookId: "B",
    fetchToCache,
  });
  await prefetchChapterStart({
    queryClient,
    context,
    bookId: "B",
    page: 40,
    fetchToCache,
  });

  expect(fetchToCache.mock.calls).toEqual([
    [`${KOMGA}/books/B/pages/1`],
    [`${KOMGA}/books/B/pages/4`],
  ]);
  queryClient.clear();
});

test("a page list already cached is not asked again", async () => {
  const { queryClient, requestJson, fetchToCache, context } = setup();

  await prefetchChapterStart({
    queryClient,
    context,
    bookId: "B",
    fetchToCache,
  });
  await prefetchChapterStart({
    queryClient,
    context,
    bookId: "B",
    fetchToCache,
  });

  expect(requestJson).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

test("leaving while the image waits for a slot drops it", async () => {
  const { queryClient, fetchToCache, context } = setup();
  const limiter = new Limiter(1);
  let release: () => void = () => {};
  const page = limiter.run(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    { priority: "high" },
  );
  const controller = new AbortController();

  const prefetch = prefetchChapterStart({
    queryClient,
    context,
    bookId: "B",
    fetchToCache,
    limiter,
    signal: controller.signal,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(limiter.waiting).toBe(1);
  controller.abort();
  await prefetch;
  release();
  await page;

  expect(fetchToCache).not.toHaveBeenCalled();
  queryClient.clear();
});

test("a page list that fails is no error and loads no image", async () => {
  const { queryClient, fetchToCache, context } = setup(
    jest.fn().mockRejectedValue(new Error("offline")),
  );

  await expect(
    prefetchChapterStart({ queryClient, context, bookId: "B", fetchToCache }),
  ).resolves.toBeUndefined();
  expect(fetchToCache).not.toHaveBeenCalled();
  queryClient.clear();
});
