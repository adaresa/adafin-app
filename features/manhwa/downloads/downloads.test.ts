import type { NetInfoState } from "@react-native-community/netinfo";
import { MANHWA_DOWNLOADS_PURGE_STORAGE_KEY } from "@/constants/Manhwa";
import type { ProgressEntry } from "@/features/manhwa/progress/progressQueue";
import { userAtom } from "@/utils/atoms/api";
import { isMeteredNetwork } from "@/utils/meteredNetwork";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import { ownerKey } from "./downloadIndex";
import {
  downloadBlocker,
  downloadIndex,
  downloadSettingsAtom,
  keepWhileReading,
  onReadSettled,
  ownerOf,
  purgeOtherAccounts,
  setNetworkState,
} from "./downloads";

jest.mock("./chapterFiles", () => ({
  expoChapterFiles: {
    remove: jest.fn(),
    removeOwnersExcept: jest.fn(),
    removeAll: jest.fn(() => true),
    removePartial: jest.fn(),
    removeCover: jest.fn(),
    freeBytes: () => 10 * 1024 ** 3,
    hasCover: () => true,
    savedCoverUri: () => undefined,
  },
}));

const { expoChapterFiles } = jest.requireMock("./chapterFiles") as {
  expoChapterFiles: {
    remove: jest.Mock;
    removeOwnersExcept: jest.Mock;
    removeAll: jest.Mock;
  };
};

const READER = ownerKey("server-1", "user-reader");
const ROOT = ownerKey("server-1", "user-root");

const copy = {
  pagesCount: 10,
  sizeBytes: 1_000,
  downloadedAt: "2026-12-01T10:00:00.000Z",
};

const put = (owner: string, bookId: string) =>
  downloadIndex.update(owner, bookId, () => ({
    owner,
    bookId,
    seriesId: "SERIES1",
    seriesTitle: "A Title",
    number: "1",
    numberSort: 1,
    pagesCount: 10,
    copy,
  }));

const signIn = (id: string) =>
  store.set(userAtom, { Id: id, ServerId: "server-1" } as never);

const network = (state: Partial<NetInfoState>) =>
  setNetworkState({
    isConnected: true,
    isInternetReachable: true,
    type: "wifi",
    details: null,
    ...state,
  } as NetInfoState);

beforeEach(() => {
  for (const record of downloadIndex.all()) {
    downloadIndex.remove(record.owner, record.bookId);
  }
  store.set(downloadSettingsAtom, {
    allowCellular: false,
    deleteAfterReading: false,
    paused: false,
  });
});

describe("whose downloads", () => {
  test("the account is the server's ID and the user's, never the address", () => {
    expect(ownerOf({ Id: "u", ServerId: "s" })).toBe("s|u");
    expect(ownerOf({ Id: "u" })).toBeUndefined();
    expect(ownerOf(null)).toBeUndefined();
  });

  test("another account signing in deletes the previous account's chapters, files included", () => {
    put(READER, "BOOK1");
    put(ROOT, "BOOK2");
    purgeOtherAccounts(ROOT);
    expect(downloadIndex.get(READER, "BOOK1")).toBeUndefined();
    expect(downloadIndex.get(ROOT, "BOOK2")).toBeDefined();
    expect(expoChapterFiles.remove).toHaveBeenCalledWith(READER, "BOOK1");
    expect(expoChapterFiles.removeOwnersExcept).toHaveBeenCalledWith(ROOT);
  });

  test("the same account signing in again keeps them", () => {
    put(READER, "BOOK1");
    purgeOtherAccounts(READER);
    expect(downloadIndex.get(READER, "BOOK1")).toBeDefined();
    expect(expoChapterFiles.remove).not.toHaveBeenCalled();
    expect(expoChapterFiles.removeAll).not.toHaveBeenCalled();
  });

  test("after the migration that dropped the bridge's downloads, the next sign-in deletes their files once", () => {
    storage.set(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY, true);
    expoChapterFiles.removeAll.mockReturnValueOnce(false);
    purgeOtherAccounts(ROOT);
    // Not gone yet: tried again at the next sign-in.
    expect(storage.getBoolean(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY)).toBe(true);
    purgeOtherAccounts(ROOT);
    purgeOtherAccounts(ROOT);
    expect(expoChapterFiles.removeAll).toHaveBeenCalledTimes(2);
    expect(storage.getBoolean(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY)).toBe(
      undefined,
    );
  });
});

describe("when downloads may run", () => {
  test("cellular and metered networks wait for Wi-Fi unless allowed", () => {
    expect(isMeteredNetwork({ type: "cellular" } as NetInfoState)).toBe(true);
    expect(
      isMeteredNetwork({
        type: "wifi",
        details: { isConnectionExpensive: true },
      } as NetInfoState),
    ).toBe(true);

    network({ type: "cellular" as never });
    expect(downloadBlocker()).toBe("wifi_only");
    store.set(downloadSettingsAtom, {
      ...store.get(downloadSettingsAtom),
      allowCellular: true,
    });
    // Past the network rule; no reading session in this test.
    expect(downloadBlocker()).toBe("no_session");
  });

  test("no network, and Pause all, come first", () => {
    network({ isConnected: false });
    expect(downloadBlocker()).toBe("offline");
    store.set(downloadSettingsAtom, {
      ...store.get(downloadSettingsAtom),
      paused: true,
    });
    expect(downloadBlocker()).toBe("paused");
  });
});

describe("onReadSettled", () => {
  const read = (position: number): ProgressEntry => ({
    serverKey: "https://media.example.com",
    userId: "user-reader",
    bookId: "BOOK1",
    seriesId: "SERIES1",
    position,
    pagesCount: 10,
    modified: "2026-12-01T12:00:00.000Z",
  });

  beforeEach(() => signIn("user-reader"));

  test("remembers the server's copy of the read for offline display", () => {
    put(READER, "BOOK1");
    onReadSettled(read(4), "saved");
    expect(downloadIndex.get(READER, "BOOK1")?.serverProgress).toEqual({
      page: 4,
      completed: false,
      readDate: "2026-12-01T12:00:00.000Z",
    });
  });

  test("deletes a finished chapter only once the server has it, when asked to", async () => {
    put(READER, "BOOK1");
    onReadSettled(read(10), "saved");
    expect(downloadIndex.get(READER, "BOOK1")).toBeDefined();

    store.set(downloadSettingsAtom, {
      ...store.get(downloadSettingsAtom),
      deleteAfterReading: true,
    });
    onReadSettled(read(10), "keep" as never);
    onReadSettled(read(9), "saved");
    expect(downloadIndex.get(READER, "BOOK1")).toBeDefined();

    onReadSettled(read(10), "conflict");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(downloadIndex.get(READER, "BOOK1")).toBeUndefined();
  });

  test("a finished chapter still open in the reader is deleted when the reader leaves it", async () => {
    put(READER, "BOOK1");
    store.set(downloadSettingsAtom, {
      ...store.get(downloadSettingsAtom),
      deleteAfterReading: true,
    });
    const leave = keepWhileReading("BOOK1");
    onReadSettled(read(10), "saved");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(downloadIndex.get(READER, "BOOK1")).toBeDefined();

    leave();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(downloadIndex.get(READER, "BOOK1")).toBeUndefined();
  });

  test("reading a finished chapter again keeps it read", () => {
    put(READER, "BOOK1");
    onReadSettled(read(10), "saved");
    onReadSettled(read(3), "saved");
    expect(downloadIndex.get(READER, "BOOK1")?.serverProgress).toMatchObject({
      page: 3,
      completed: true,
    });
  });
});
