/**
 * Reading progress on the flow test server, set and read as another device of
 * the reader would: api 1 through the bridge's exchange and the front's gate,
 * api 2 as the chapters' Jellyfin user data.
 */
import { getUserDataApi } from "@jellyfin/sdk/lib/utils/api";
import { testerFetch } from "./network";
import { type FlowAccount, type FlowManhwa, flowServer } from "./server";
import { type SignedIn, signIn, signOut } from "./session";

const request = async (
  path: string,
  init: RequestInit & { headers: Record<string, string> },
) => {
  const response = await testerFetch(flowServer().url + path, {
    ...init,
    credentials: "omit",
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path}: ${response.status}`);
  }
  return response;
};

/** Runs `work` with a bridge session of `account`, opened and closed around it. */
const withReadingSession = async <T>(
  work: (headers: Record<string, string>) => Promise<T>,
  account: FlowAccount = flowServer().users.root,
): Promise<T> => {
  const jellyfin = await signIn(account, {
    deviceId: "flow-test-reader",
    tester: true,
  });
  const origin = { Origin: flowServer().url };
  try {
    const exchanged = await request("/manhwa-auth/native/exchange", {
      method: "POST",
      headers: {
        ...origin,
        Authorization: `Bearer ${jellyfin.api.accessToken}`,
      },
    });
    const { session } = (await exchanged.json()) as { session: string };
    const headers = { ...origin, "X-Manhwa-Session": session };
    try {
      return await work(headers);
    } finally {
      await request("/manhwa-auth/logout", { method: "POST", headers });
    }
  } finally {
    await signOut(jellyfin);
  }
};

/** Leaves `bookId` read up to `page` (1-based), as another device would. */
export const setChapterRead = (bookId: string, page: number) =>
  withReadingSession((headers) =>
    request(`/manhwa/api/v1/books/${bookId}/read-progress`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ page }),
    }),
  );

/** Every seeded chapter back to unread. */
export const resetReading = () =>
  withReadingSession(async (headers) => {
    for (const book of flowServer().manhwa.books) {
      await testerFetch(
        `${flowServer().url}/manhwa/api/v1/books/${book.id}/read-progress`,
        { method: "DELETE", headers, credentials: "omit" },
      );
    }
  });

/** Where the server says the reader got to in `bookId`: the page, or nothing. */
export const readProgress = (bookId: string) =>
  withReadingSession(async (headers) => {
    const response = await request(`/manhwa/api/v1/books/${bookId}`, {
      headers,
    });
    const book = (await response.json()) as {
      readProgress?: { page: number; completed: boolean } | null;
    };
    return book.readProgress ?? undefined;
  });

// ------------------------------------------------------------------ api 2

/** Runs `work` signed in as `account` on a device of the test's own. */
const asReader = async <T>(
  work: (session: SignedIn) => Promise<T>,
  account: FlowAccount = flowServer().users.root,
): Promise<T> => {
  const session = await signIn(account, {
    deviceId: "flow-test-reader",
    tester: true,
  });
  try {
    return await work(session);
  } finally {
    await signOut(session);
  }
};

/** Jellyfin's ticks per page, as the plugin's contract keeps progress. */
const TICKS_PER_PAGE = 10_000;

const api2 = {
  /** Leaves `bookId` part-way at `page` (1-based), as Jellyfin's web reader would. */
  setChapterRead: (bookId: string, page: number) =>
    asReader(({ api, user }) =>
      getUserDataApi(api).updateItemUserData({
        itemId: bookId,
        userId: user.Id,
        updateUserItemDataDto: {
          PlaybackPositionTicks: (page - 1) * TICKS_PER_PAGE,
          LastPlayedDate: new Date().toISOString(),
        },
      }),
    ),
  /** Every chapter back to never read: marking unplayed clears its date too. */
  resetReading: () =>
    asReader(async ({ api, user }) => {
      for (const book of flowServer().manhwa2.books) {
        await getUserDataApi(api).markUnplayedItem({
          itemId: book.id,
          userId: user.Id,
        });
      }
    }),
  /** The 1-based page Jellyfin holds for `bookId`, or nothing when never read. */
  readProgress: (bookId: string) =>
    asReader(async ({ api, user }) => {
      const { data } = await getUserDataApi(api).getItemUserData({
        itemId: bookId,
        userId: user.Id,
      });
      if (!data.Played && !data.LastPlayedDate) return undefined;
      return {
        page:
          Math.floor((data.PlaybackPositionTicks ?? 0) / TICKS_PER_PAGE) + 1,
        completed: data.Played === true,
      };
    }),
};

/** One manhwa API of the flow server, for a flow that runs over both. */
export interface FlowManhwaApi {
  readonly name: string;
  /** The server the app signs in to. */
  readonly url: string;
  readonly manhwa: FlowManhwa;
  /** The strip's images of a chapter: pages for api 1, tiles for api 2. */
  readonly images: (book: FlowManhwa["books"][number]) => number;
  /** The image a URL fetched, by its place in the chapter, or undefined. */
  readonly imageOf: (bookId: string, url: string) => string | undefined;
  /** What every image of the chapter is fetched as, in `imageOf`'s terms. */
  readonly imageNames: (book: FlowManhwa["books"][number]) => string[];
  /** Whether an image request carried this API's credentials. */
  readonly signedIn: (headers: Record<string, string>) => boolean;
  readonly setChapterRead: (bookId: string, page: number) => Promise<unknown>;
  readonly resetReading: () => Promise<unknown>;
  readonly readProgress: (
    bookId: string,
  ) => Promise<{ page: number; completed: boolean } | undefined>;
}

const between = (url: string, start: string, end?: string) => {
  const at = url.indexOf(start);
  if (at < 0) return undefined;
  const rest = url.slice(at + start.length);
  return end ? rest.split(end)[0] : rest;
};

/** Api 1 (the bridge and Komga) and api 2 (the plugin), each on its own address. */
export const flowManhwaApis = (): FlowManhwaApi[] => {
  const server = flowServer();
  return [
    {
      name: "api 1",
      url: server.url,
      manhwa: server.manhwa,
      images: (book) => book.pages,
      imageOf: (bookId, url) => between(url, `/books/${bookId}/pages/`),
      imageNames: (book) =>
        Array.from({ length: book.pages }, (_, index) => String(index + 1)),
      signedIn: (headers) => Boolean(headers["X-Manhwa-Session"]),
      setChapterRead,
      resetReading,
      readProgress,
    },
    {
      name: "api 2",
      url: server.api2Url,
      manhwa: server.manhwa2,
      images: (book) => book.tiles ?? book.pages,
      imageOf: (bookId, url) => between(url, `/chapters/${bookId}/tiles/`, "?"),
      imageNames: (book) =>
        Array.from({ length: book.tiles ?? book.pages }, (_, index) =>
          String(index),
        ),
      signedIn: (headers) => /Token="[^"]+"/.test(headers.Authorization ?? ""),
      ...api2,
    },
  ];
};
