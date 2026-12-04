/**
 * Reading progress on the flow test server, set and read as another device of
 * the reader would: as the chapters' Jellyfin user data, which the plugin
 * reads.
 */
import { getUserDataApi } from "@jellyfin/sdk/lib/utils/api";
import { type FlowAccount, type FlowManhwa, flowServer } from "./server";
import { type SignedIn, signIn, signOut } from "./session";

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

/** Leaves `bookId` part-way at `page` (1-based), as Jellyfin's web reader would. */
export const setChapterRead = (bookId: string, page: number) =>
  asReader(({ api, user }) =>
    getUserDataApi(api).updateItemUserData({
      itemId: bookId,
      userId: user.Id,
      updateUserItemDataDto: {
        PlaybackPositionTicks: (page - 1) * TICKS_PER_PAGE,
        LastPlayedDate: new Date().toISOString(),
      },
    }),
  );

/** Every chapter back to never read: marking unplayed clears its date too. */
export const resetReading = () =>
  asReader(async ({ api, user }) => {
    for (const book of flowServer().manhwa.books) {
      await getUserDataApi(api).markUnplayedItem({
        itemId: book.id,
        userId: user.Id,
      });
    }
  });

/** The 1-based page Jellyfin holds for `bookId`, or nothing when never read. */
export const readProgress = (bookId: string) =>
  asReader(async ({ api, user }) => {
    const { data } = await getUserDataApi(api).getItemUserData({
      itemId: bookId,
      userId: user.Id,
    });
    if (!data.Played && !data.LastPlayedDate) return undefined;
    return {
      page: Math.floor((data.PlaybackPositionTicks ?? 0) / TICKS_PER_PAGE) + 1,
      completed: data.Played === true,
    };
  });

/** The 0-based tile a URL fetched from `bookId`, or undefined for another URL. */
export const tileOf = (bookId: string, url: string): string | undefined => {
  const marker = `/chapters/${bookId}/tiles/`;
  const at = url.indexOf(marker);
  return at < 0 ? undefined : url.slice(at + marker.length).split("?")[0];
};

/** Every tile of a chapter, in `tileOf`'s terms. */
export const tileNames = (book: FlowManhwa["books"][number]): string[] =>
  Array.from({ length: book.tiles }, (_, index) => String(index));
