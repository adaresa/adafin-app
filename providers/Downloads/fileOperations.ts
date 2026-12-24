import { Directory, File, Paths } from "expo-file-system";
import { DOWNLOAD_PART_FILE_SUFFIX } from "@/constants/Downloads";
import { getAllDownloadedItems, getDownloadedItemById } from "./database";
import { getPendingDownloads, type PendingDownload } from "./pendingDownloads";
import type { DownloadedItem } from "./types";
import {
  filePathToUri,
  isPlainFileName,
  subtitleFileName,
  trickplayDirName,
} from "./utils";

/** What owns files in Documents: a finished download, or the record of one in flight. */
type FileOwner = Pick<DownloadedItem, "mediaSource"> & {
  videoFileName?: string;
  videoFilePath?: string;
};

type OwnedNames = { video?: string; subtitles: string[]; trickplay?: string };

/**
 * Names in Documents of everything `owner` wrote, or was about to write. Subtitle and trickplay
 * names come from the video's through the writer's builders, never a stored DeliveryUrl: a failed
 * subtitle keeps the server's URL while its partial file sits at the writer's name.
 */
function ownedNames(owner: FileOwner): OwnedNames {
  // A download saved before videoFileName existed only carries the path.
  const video = owner.videoFileName ?? owner.videoFilePath?.split("/").pop();
  if (!isPlainFileName(video)) return { subtitles: [] };
  return {
    video,
    subtitles: (owner.mediaSource?.MediaStreams ?? [])
      // Whatever its label: the database relabels text ones that were fetched as files.
      .filter((stream) => stream?.Type === "Subtitle")
      .map((stream) => subtitleFileName(video, stream)),
    trickplay: trickplayDirName(video),
  };
}

/**
 * Names in use by every download other than `self`. Downloads used to be named after their
 * title, so two older ones can share files.
 */
function namesUsedByOthers(self: {
  pending?: string;
  finished?: string | null;
}): Set<string> {
  const used = new Set<string>();
  const add = (owner: FileOwner) => {
    const { video, subtitles, trickplay } = ownedNames(owner);
    for (const name of [video, ...subtitles, trickplay]) {
      if (name) used.add(name);
    }
  };
  for (const download of getAllDownloadedItems()) {
    if (self.finished && download.item.Id === self.finished) continue;
    add(download);
  }
  for (const pending of getPendingDownloads()) {
    if (pending.itemId !== self.pending) add(pending);
  }
  return used;
}

/** Removes one entry from Documents. A failure is logged and does not stop the rest. */
function removeFromDocuments(
  Entry: typeof File | typeof Directory,
  name: string,
  label: string,
): void {
  try {
    const entry = new Entry(Paths.document, name);
    if (entry.exists) {
      entry.delete();
      console.log(`[DELETE] ${label} deleted: ${name}`);
    }
  } catch (error) {
    console.error(`[DELETE] Failed to delete ${label}:`, error);
  }
}

function deleteSidecars(
  { subtitles, trickplay }: OwnedNames,
  usedElsewhere: Set<string>,
): void {
  for (const name of subtitles) {
    if (!usedElsewhere.has(name)) removeFromDocuments(File, name, "Subtitle");
  }
  if (trickplay && !usedElsewhere.has(trickplay)) {
    removeFromDocuments(Directory, trickplay, "Trickplay directory");
  }
}

function deleteVideoFile(filePath: string): void {
  try {
    const videoFile = new File(filePathToUri(filePath));
    if (videoFile.exists) {
      videoFile.delete();
      console.log(`[DELETE] Video file deleted: ${filePath}`);
    }
  } catch (error) {
    console.error("Failed to delete video file:", error);
    throw error;
  }
}

/** Deletes an item's video, subtitles and trickplay, leaving files another download uses. */
export function deleteAllAssociatedFiles(item: DownloadedItem): void {
  try {
    const names = ownedNames(item);
    const usedElsewhere = namesUsedByOthers({ finished: item.item.Id });

    if (
      item.videoFilePath &&
      !(names.video && usedElsewhere.has(names.video))
    ) {
      deleteVideoFile(item.videoFilePath);
    }
    deleteSidecars(names, usedElsewhere);
  } catch (error) {
    console.error("[DELETE] Error deleting associated files:", error);
    throw error;
  }
}

/**
 * Deletes the files of a download whose place in the database another took. Files the database
 * still lists stay. Never throws: the download that replaced it is finished either way.
 */
export function deleteReplacedDownload(replaced: DownloadedItem): void {
  try {
    const names = ownedNames(replaced);
    const usedElsewhere = namesUsedByOthers({});
    if (names.video && !usedElsewhere.has(names.video)) {
      removeFromDocuments(File, names.video, "Replaced video file");
    }
    deleteSidecars(names, usedElsewhere);
  } catch (error) {
    console.error("[DELETE] Failed to remove a replaced download:", error);
  }
}

/** What the cleanup needs of a pending record. A start knows it before it saves one. */
type AbandonedDownload = Pick<
  PendingDownload,
  "itemId" | "mediaSource" | "videoFileName"
>;

/**
 * Deletes what an abandoned download left: subtitles and trickplay are written before native
 * gets the video, and Android's `<name>.part` survives a process kill. Never throws: it runs on
 * failure paths. Files another download uses are left alone.
 */
export function deletePendingDownloadFiles(download: AbandonedDownload): void {
  try {
    const names = ownedNames(download);
    const usedElsewhere = namesUsedByOthers({ pending: download.itemId });

    if (names.video && !usedElsewhere.has(names.video)) {
      removeFromDocuments(File, names.video, "Video file");
      removeFromDocuments(
        File,
        `${names.video}${DOWNLOAD_PART_FILE_SUFFIX}`,
        "Partial video file",
      );
    }
    deleteSidecars(names, usedElsewhere);
  } catch (error) {
    console.error("[DELETE] Failed to clean up an abandoned download:", error);
  }
}

/**
 * Deletes a completed video no download accounts for: the native cancel is asynchronous, so a
 * cancelled transfer can still land. A name in use belongs to a finished or newer download of
 * the same item and is left alone. Never throws, it runs in an event handler.
 */
export function deleteUnclaimedVideo(filePath: string): void {
  try {
    const name = filePath.split("/").pop();
    if (!isPlainFileName(name) || namesUsedByOthers({}).has(name)) return;
    removeFromDocuments(File, name, "Unclaimed video file");
  } catch (error) {
    console.error("[DELETE] Failed to remove an unclaimed video:", error);
  }
}

/** Video plus trickplay bytes. */
export function getDownloadedItemSize(id: string): number {
  const item = getDownloadedItemById(id);
  if (!item) return 0;

  const videoSize = item.videoFileSize || 0;
  const trickplaySize = item.trickPlayData?.size || 0;

  return videoSize + trickplaySize;
}

export function calculateTotalDownloadedSize(): number {
  const items = getAllDownloadedItems();
  return items.reduce((sum, item) => {
    // Trickplay counts too, as in getDownloadedItemSize.
    const trickplaySize = item.trickPlayData?.size ?? 0;
    // The size on disk self-heals items stored with a videoFileSize of 0; the
    // stored value is the fallback.
    if (item.videoFilePath) {
      try {
        const file = new File(filePathToUri(item.videoFilePath));
        if (file.exists) {
          return sum + (file.size ?? item.videoFileSize ?? 0) + trickplaySize;
        }
      } catch (error) {
        console.warn("Failed to stat downloaded file for size:", error);
      }
    }
    return sum + (item.videoFileSize ?? 0) + trickplaySize;
  }, 0);
}
