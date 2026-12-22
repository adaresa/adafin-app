// Covers of downloaded music, kept beside the songs so they show offline.
import { Directory, File, Paths } from "expo-file-system";
import { safeNamePart } from "@/providers/Downloads/utils";
import { optionsWithOptionalHeaders } from "@/utils/customHeaders";
import { audioStorageEvents } from "./events";

const COVER_DIR = "streamyfin-audio-covers";

const coverName = (titleId: string) => `${safeNamePart(titleId)}.jpg`;
const nameOf = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

const coverFile = (titleId: string) =>
  new File(new Directory(Paths.document, COVER_DIR), coverName(titleId));

// Read once: every row of a queue asks for its cover, each time the queue changes.
let keptNames: Set<string> | undefined;
const kept = (): Set<string> => {
  if (!keptNames) {
    const directory = new Directory(Paths.document, COVER_DIR);
    keptNames = new Set(
      directory.exists ? directory.list().map(({ uri }) => nameOf(uri)) : [],
    );
  }
  return keptNames;
};

/** The kept cover of an album, or of a song without one. */
export const keptCoverUri = (titleId: string): string | undefined => {
  try {
    return kept().has(coverName(titleId)) ? coverFile(titleId).uri : undefined;
  } catch {
    return undefined;
  }
};

const underWay = new Set<string>();

/** Downloads a cover to keep. `itemId` is one of its songs, for who follows it. */
export const keepCover = async (
  titleId: string,
  itemId: string,
  url: string,
  headers: Record<string, string> | undefined,
): Promise<void> => {
  const name = coverName(titleId);
  if (underWay.has(name)) return;
  underWay.add(name);
  try {
    const directory = new Directory(Paths.document, COVER_DIR);
    if (!directory.exists) directory.create();
    // Android writes as it downloads: half a cover must not pass for a kept one.
    const pending = new File(Paths.cache, `cover-${name}`);
    await File.downloadFileAsync(
      url,
      pending,
      optionsWithOptionalHeaders({ idempotent: true }, headers),
    );
    await pending.move(coverFile(titleId));
    kept().add(name);
    audioStorageEvents.emit("change", { itemId });
  } catch {
    // The server's own cover shows while it can be reached.
  } finally {
    underWay.delete(name);
  }
};

/** Deletes every kept cover but these. */
export const pruneCovers = (titleIds: ReadonlySet<string>): void => {
  try {
    const directory = new Directory(Paths.document, COVER_DIR);
    if (!directory.exists) return;
    const names = new Set([...titleIds].map(coverName));
    for (const entry of directory.list()) {
      const name = nameOf(entry.uri);
      if (names.has(name)) continue;
      entry.delete();
      kept().delete(name);
    }
  } catch {
    // Tried again after the next change.
  }
};
