import type { Api } from "@jellyfin/sdk";
import { QueryClient } from "@tanstack/react-query";
import { Limiter } from "@/features/manhwa/session/limiter";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import { api2Source } from "@/features/manhwa/source/api2";
import { prefetchChapterStart } from "./prefetch";

const JELLYFIN = "https://media.example.com/jellyfin";
const BASE = `${JELLYFIN}/adafin/v1/manhwa`;
// Four pages of one tile each.
const TILES = {
  version: "v",
  pages: 4,
  tiles: [0, 1, 2, 3].map((page) => ({ page, width: 720, height: 1000 })),
};
const tile = (bookId: string, index: number) =>
  `${BASE}/chapters/${bookId}/tiles/${index}?v=v`;

const setup = (requestJson = jest.fn().mockResolvedValue(TILES)) => {
  const queryClient = new QueryClient();
  const session = { requestJson } as unknown as ManhwaTransport;
  const fetchToCache = jest.fn().mockResolvedValue(true);
  const source = api2Source(
    { api: 2, baseUrl: BASE, offline: true, maxConcurrentRequests: 4 },
    { basePath: JELLYFIN } as Api,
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
  expect(requestJson.mock.calls[0][0]).toBe(`${BASE}/chapters/BOOK1/pages`);
  expect(fetchToCache.mock.calls).toEqual([[tile("BOOK1", 2)]]);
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

  expect(fetchToCache.mock.calls).toEqual([[tile("B", 0)], [tile("B", 3)]]);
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
