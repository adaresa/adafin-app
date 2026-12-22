// Covers of downloaded music, kept beside the songs so they show offline.
import { Directory, File, Paths } from "expo-file-system";
import { safeNamePart } from "@/providers/Downloads/utils";
import { optionsWithOptionalHeaders } from "@/utils/customHeaders";
import { audioStorageEvents } from "./events";

const COVER_DIR = "streamyfin-audio-covers";

const coverFile = (titleId: string) =>
  new File(
    new Directory(Paths.document, COVER_DIR),
    `${safeNamePart(titleId)}.jpg`,
  );

/** The kept cover of an album, or of a song without one. */
export const keptCoverUri = (titleId: string): string | undefined => {
  try {
    const file = coverFile(titleId);
    return file.exists ? file.uri : undefined;
  } catch {
    return undefined;
  }
};

/** Downloads a cover to keep. `itemId` is one of its songs, for who follows it. */
export const keepCover = async (
  titleId: string,
  itemId: string,
  url: string,
  headers: Record<string, string> | undefined,
): Promise<void> => {
  try {
    const directory = new Directory(Paths.document, COVER_DIR);
    if (!directory.exists) directory.create();
    await File.downloadFileAsync(
      url,
      coverFile(titleId),
      optionsWithOptionalHeaders({ idempotent: true }, headers),
    );
    audioStorageEvents.emit("change", { itemId });
  } catch {
    // The server's own cover shows while it can be reached.
  }
};

/** Deletes every kept cover but these. */
export const pruneCovers = (titleIds: ReadonlySet<string>): void => {
  try {
    const directory = new Directory(Paths.document, COVER_DIR);
    if (!directory.exists) return;
    const names = new Set(
      [...titleIds].map((id) => `/${safeNamePart(id)}.jpg`),
    );
    for (const entry of directory.list()) {
      const name = entry.uri.slice(entry.uri.lastIndexOf("/"));
      if (!names.has(name)) entry.delete();
    }
  } catch {
    // Tried again after the next change.
  }
};
