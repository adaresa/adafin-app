/**
 * The offline chapters on disk (app-v1-spec §2.6), through expo-file-system.
 *
 * Layout: `<root>/<server id>/<user id>/<book id>/` holds a committed
 * chapter, `<book id>.partial/` one still downloading, `<root>/<server
 * id>/<user id>/covers/<series id>` the series covers.
 *
 * - The root is Application Support on iOS, so the chapters are not shown in
 *   the Files app, and it is excluded from iCloud and device backups once
 *   (`modules/adafin-file-attributes`); everything below it inherits that.
 *   On Android it is the app's private files folder.
 * - A page is downloaded straight into the partial folder; expo-file-system
 *   writes to a temporary file and moves it into place only after a 2xx
 *   answer, so a page that exists there is a whole response.
 * - Committing writes the manifest, then renames the partial folder over the
 *   old copy, so a chapter is either complete on disk or not there.
 */
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
  canExcludeFromBackup,
  excludeFromBackup,
} from "@/modules/adafin-file-attributes";
import {
  type ChapterManifest,
  IMAGE_HEAD_BYTES,
  looksLikeImage,
  MANIFEST_FILE,
  parseManifest,
} from "./manifest";

export interface ChapterFiles {
  /** A page already in the partial folder, whole and an image. */
  hasPartialPage(owner: string, bookId: string, file: string): boolean;
  /** Where a page downloads to; creates the partial folder. */
  partialPageUri(owner: string, bookId: string, file: string): string;
  /** Whether a downloaded file is a non-empty image; removes it when not. */
  checkPage(uri: string): Promise<boolean>;
  partialPageSize(owner: string, bookId: string, file: string): number;
  /** Writes the manifest and moves the partial folder into place. */
  commit(owner: string, bookId: string, manifest: ChapterManifest): void;
  readManifest(owner: string, bookId: string): ChapterManifest | undefined;
  /** A page's file URI in the committed copy, without checking it is there. */
  committedPageUri(owner: string, bookId: string, file: string): string;
  /** A page's file URI in the committed copy, else in the partial folder. */
  localPageUri(owner: string, bookId: string, file: string): string | undefined;
  /** Removes a chapter's copy and any partial download. */
  remove(owner: string, bookId: string): void;
  /** Removes the partial download only. */
  removePartial(owner: string, bookId: string): void;
  /** Removes every account's folder except `owner`'s. */
  removeOwnersExcept(owner: string): void;
  /** Removes every account's chapters; whether the store is gone. */
  removeAll(): boolean;
  coverUri(owner: string, seriesId: string): string;
  hasCover(owner: string, seriesId: string): boolean;
  removeCover(owner: string, seriesId: string): void;
  /** The saved cover's file URI, if there is one. */
  savedCoverUri(owner: string, seriesId: string): string | undefined;
  freeBytes(): number;
}

const safe = (segment: string) => segment.replace(/[^A-Za-z0-9._-]/g, "_");

const ownerSegments = (owner: string) => owner.split("|").map(safe);

/** The store's root. Not created until something is downloaded. */
const storeRoot = (): Directory =>
  Platform.OS === "ios"
    ? new Directory(
        Paths.document.parentDirectory,
        "Library",
        "Application Support",
        "adafin",
        "manhwa",
      )
    : new Directory(Paths.document, "adafin", "manhwa");

let rootReady = false;

const ensureRoot = (): Directory => {
  const root = storeRoot();
  if (!rootReady) {
    if (!root.exists) root.create({ intermediates: true, idempotent: true });
    // Once per launch: cheap, and it covers a store made by a build that
    // could not exclude it yet.
    if (canExcludeFromBackup()) excludeFromBackup(root.uri);
    rootReady = true;
  }
  return root;
};

const ownerDir = (owner: string) =>
  new Directory(storeRoot(), ...ownerSegments(owner));

const chapterDir = (owner: string, bookId: string) =>
  new Directory(ownerDir(owner), safe(bookId));

const partialDir = (owner: string, bookId: string) =>
  new Directory(ownerDir(owner), `${safe(bookId)}.partial`);

const deleteIfExists = (item: Directory | File) => {
  try {
    if (item.exists) item.delete();
  } catch {
    // Already gone, or the OS still holds it: the next sweep tries again.
  }
};

const readHead = async (file: File): Promise<Uint8Array> => {
  const handle = file.open();
  try {
    return await handle.readBytes(IMAGE_HEAD_BYTES);
  } finally {
    handle.close();
  }
};

export const expoChapterFiles: ChapterFiles = {
  hasPartialPage: (owner, bookId, file) => {
    const page = new File(partialDir(owner, bookId), file);
    return page.exists && page.size > 0;
  },

  partialPageUri: (owner, bookId, file) => {
    ensureRoot();
    const dir = partialDir(owner, bookId);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return new File(dir, file).uri;
  },

  checkPage: async (uri) => {
    const file = new File(uri);
    try {
      if (
        file.exists &&
        file.size > 0 &&
        looksLikeImage(await readHead(file))
      ) {
        return true;
      }
    } catch {
      // Unreadable counts as broken.
    }
    deleteIfExists(file);
    return false;
  },

  partialPageSize: (owner, bookId, file) => {
    const page = new File(partialDir(owner, bookId), file);
    return page.exists ? page.size : 0;
  },

  commit: (owner, bookId, manifest) => {
    const partial = partialDir(owner, bookId);
    // Synchronously: `write` is async in expo-file-system 58, and the rename
    // below then moved the folder from under it, leaving no manifest.
    new File(partial, MANIFEST_FILE).writeSync(JSON.stringify(manifest));
    const target = chapterDir(owner, bookId);
    // The old edition goes only now that the new one is whole.
    deleteIfExists(target);
    partial.rename(target.name);
  },

  readManifest: (owner, bookId) => {
    const file = new File(chapterDir(owner, bookId), MANIFEST_FILE);
    try {
      return file.exists ? parseManifest(file.textSync()) : undefined;
    } catch {
      return undefined;
    }
  },

  committedPageUri: (owner, bookId, file) =>
    new File(chapterDir(owner, bookId), file).uri,

  localPageUri: (owner, bookId, file) => {
    for (const dir of [chapterDir(owner, bookId), partialDir(owner, bookId)]) {
      const page = new File(dir, file);
      if (page.exists) return page.uri;
    }
    return undefined;
  },

  remove: (owner, bookId) => {
    deleteIfExists(chapterDir(owner, bookId));
    deleteIfExists(partialDir(owner, bookId));
  },

  removePartial: (owner, bookId) => {
    deleteIfExists(partialDir(owner, bookId));
  },

  removeOwnersExcept: (owner) => {
    const root = storeRoot();
    if (!root.exists) return;
    const [serverSegment, userSegment] = ownerSegments(owner);
    for (const server of root.list()) {
      if (!(server instanceof Directory)) continue;
      if (server.name !== serverSegment) {
        deleteIfExists(server);
        continue;
      }
      for (const user of server.list()) {
        if (user.name !== userSegment) deleteIfExists(user);
      }
    }
  },

  removeAll: () => {
    const root = storeRoot();
    deleteIfExists(root);
    return !root.exists;
  },

  coverUri: (owner, seriesId) => {
    ensureRoot();
    const dir = new Directory(ownerDir(owner), "covers");
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return new File(dir, safe(seriesId)).uri;
  },

  hasCover: (owner, seriesId) =>
    new File(ownerDir(owner), "covers", safe(seriesId)).exists,

  removeCover: (owner, seriesId) => {
    deleteIfExists(new File(ownerDir(owner), "covers", safe(seriesId)));
  },

  savedCoverUri: (owner, seriesId) => {
    const file = new File(ownerDir(owner), "covers", safe(seriesId));
    return file.exists && file.size > 0 ? file.uri : undefined;
  },

  freeBytes: () => Paths.availableDiskSpace,
};
