import type {
  BaseItemDto,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import escapeRegExp from "lodash/escapeRegExp";
import {
  DOWNLOAD_SUBTITLE_INFIX,
  DOWNLOAD_TRICKPLAY_DIR_SUFFIX,
} from "@/constants/Downloads";

/** The id of an item's download toasts: a failure takes the place of the toast that said it started. */
export const getDownloadToastId = (itemId: string): string =>
  `download-${itemId}`;

/**
 * Replaces all but letters, digits, "_" and "-": names built from server data are joined onto
 * Documents, where a separator or ".." would put the file elsewhere.
 */
export function safeNamePart(value: unknown): string {
  return String(value).replace(/[^A-Za-z0-9_-]/g, "_");
}

/** A single file name, for one kept as given (read from storage, chosen by a subtitle provider). */
export function isPlainFileName(name: string | undefined): name is string {
  return !!name && name !== "." && name !== ".." && !/[/\\]/.test(name);
}

/**
 * Name, in Documents, of a new download's video. Unique: older versions named it after the title,
 * which films of one title and year share, as do shows whose titles have no Latin letters.
 */
export function mediaFileName(
  itemId: string,
  mediaSourceId: string,
  extension: string,
): string {
  return [itemId, mediaSourceId, extension].map(safeNamePart).join(".");
}

/** From the stored video name, so an older download's files are found under the names they have. */
const videoFileStem = (videoFileName: string): string =>
  videoFileName.replace(/\.[^.]*$/, "");

/** Name, in Documents, of the local copy of an external subtitle stream. */
export function subtitleFileName(
  videoFileName: string,
  stream: MediaStream,
): string {
  const extension = safeNamePart(stream.Codec || "srt");
  return `${videoFileStem(videoFileName)}${DOWNLOAD_SUBTITLE_INFIX}${safeNamePart(stream.Index)}.${extension}`;
}

/** Name, in Documents, of the folder holding a download's trickplay sheets. */
export function trickplayDirName(videoFileName: string): string {
  return `${videoFileStem(videoFileName)}${DOWNLOAD_TRICKPLAY_DIR_SUFFIX}`;
}

/** Name, in the Live Activity directory, of the poster staged for an item's download. */
export function liveActivityPosterFileName(item: BaseItemDto): string {
  return `${safeNamePart(item.Id)}.jpg`;
}

/** Native modules expect plain paths. */
export function uriToFilePath(uri: string): string {
  return uri.replace(/^file:\/\//, "");
}

// The root, a directory of containers and a container: a shorter path has no sibling
// container to have moved from.
const CONTAINER_PATH_MIN_SEGMENTS = 3;

/**
 * Moves a stored location inside Documents onto the current Documents directory: an iOS app
 * update can move the app's UUID container, leaving stored paths on the old one. Other locations
 * come back unchanged, in their stored form. Callers skip Android, where it never moves.
 */
export function rebaseOntoDocuments(
  stored: string,
  documentsUri: string,
): string {
  return rebaseOntoAppDirectory(stored, documentsUri, documentsUri);
}

/**
 * {@link rebaseOntoDocuments} for any app directory (`directoryUri`, now); `documentsUri`
 * locates the container, Documents sits at its top on iOS.
 */
export function rebaseOntoAppDirectory(
  stored: string,
  directoryUri: string,
  documentsUri: string,
): string {
  return appDirectoryRebaser(directoryUri, documentsUri)(stored);
}

/** {@link rebaseOntoAppDirectory} with the directory's work done once, for many locations. */
export function appDirectoryRebaser(
  directoryUri: string,
  documentsUri: string,
): (stored: string) => string {
  const directory = withoutTrailingSlashes(uriToFilePath(directoryUri));

  // Only the same directory in a sibling container (same parent, any UUID) is the old one, so a
  // "Documents" elsewhere is left alone. iOS "/private/var" is "/var", so both forms match.
  const documents = withoutTrailingSlashes(uriToFilePath(documentsUri));
  const container = withoutPrivate(
    documents.slice(0, documents.lastIndexOf("/")),
  );
  const directoryInContainer = withoutPrivate(directory);
  const segments = container.split("/");
  // Null when the directory is not in the container, or the container has no sibling to have
  // moved from: then nothing outside the directory moves.
  const inSiblingDirectory =
    directoryInContainer.startsWith(`${container}/`) &&
    segments.length >= CONTAINER_PATH_MIN_SEGMENTS
      ? new RegExp(
          `^${escapeRegExp(segments.slice(0, -1).join("/"))}/[^/]+/${escapeRegExp(
            directoryInContainer.slice(container.length + 1),
          )}/`,
        )
      : null;

  return (stored) => {
    if (!stored.startsWith("file://") && !stored.startsWith("/")) return stored;
    const path = uriToFilePath(stored);
    if (path === directory || path.startsWith(`${directory}/`)) return stored;
    if (!inSiblingDirectory) return stored;

    const inSibling = withoutPrivate(path);
    const match = inSiblingDirectory.exec(inSibling);
    if (!match) return stored;

    const rebased = `${directory}/${inSibling.slice(match[0].length)}`;
    return stored.startsWith("file://") ? filePathToUri(rebased) : rebased;
  };
}

function withoutTrailingSlashes(path: string): string {
  return path.replace(/\/+$/, "");
}

function withoutPrivate(path: string): string {
  return path.replace(/^\/private(?=\/)/, "");
}

/** expo-file-system's File constructor needs a file:// URI. */
export function filePathToUri(path: string): string {
  if (path.startsWith("file://")) {
    return path;
  }
  return `file://${path}`;
}
