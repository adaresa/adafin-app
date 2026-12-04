/**
 * What a downloaded chapter looks like on disk (app-v1-spec §2.6): pages
 * named `0001.jpg` and so on, keeping the server's media type, and a
 * `manifest.json` describing them, written last.
 */
import type { ReaderPage } from "@/features/manhwa/reader/pages";

export const MANIFEST_FILE = "manifest.json";

export interface ManifestPage {
  /** 1-based place in the strip: api 1's page number, api 2's tile + 1. */
  n: number;
  /** The 1-based source page of api 2's tiles; api 1's pages are `n`. */
  p?: number;
  /** The file in the chapter's folder. */
  file: string;
  /** The server's file name and media type, for the progress locator. */
  fileName: string;
  mediaType: string;
  width?: number;
  height?: number;
  bytes: number;
}

export interface ChapterManifest {
  version: 1;
  bookId: string;
  seriesId: string;
  seriesTitle: string;
  number: string;
  numberSort: number;
  /** Source pages, which progress counts (not the images, for api 2). */
  pagesCount: number;
  fileHash?: string;
  /** Api 2's chapter version, when the images are its tiles. */
  chapterVersion?: string;
  sizeBytes: number;
  downloadedAt: string;
  pages: ManifestPage[];
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

/** The page's file name on disk: its number, then the server's type. */
export const pageFileName = (
  page: Pick<ReaderPage, "number" | "mediaType" | "fileName">,
): string => {
  const fromType = EXTENSIONS[page.mediaType.toLowerCase()];
  const fromName = /\.([A-Za-z0-9]{1,5})$/.exec(page.fileName)?.[1];
  const extension = (fromType ?? fromName ?? "img").toLowerCase();
  return `${String(page.number).padStart(4, "0")}.${extension}`;
};

const startsWith = (bytes: Uint8Array, prefix: number[], at = 0) =>
  bytes.length >= at + prefix.length &&
  prefix.every((byte, index) => bytes[at + index] === byte);

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/**
 * Whether a file's first bytes are an image the reader can draw: JPEG, PNG
 * and WebP (the spec's three), plus GIF and the ISO formats (AVIF, HEIC)
 * the server may also hold. An error page saved as a page fails this.
 */
export const looksLikeImage = (head: Uint8Array): boolean =>
  startsWith(head, [0xff, 0xd8, 0xff]) ||
  startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
  (startsWith(head, ascii("RIFF")) && startsWith(head, ascii("WEBP"), 8)) ||
  startsWith(head, ascii("GIF8")) ||
  startsWith(head, ascii("ftyp"), 4);

/** Bytes needed to tell the formats above apart. */
export const IMAGE_HEAD_BYTES = 12;

export const buildManifest = (
  chapter: Omit<ChapterManifest, "version" | "pages" | "sizeBytes">,
  pages: readonly ReaderPage[],
  sizeOf: (file: string) => number,
): ChapterManifest => {
  const manifestPages = pages.map((page): ManifestPage => {
    const file = pageFileName(page);
    return {
      n: page.number,
      ...(page.page !== undefined ? { p: page.page } : {}),
      file,
      fileName: page.fileName,
      mediaType: page.mediaType,
      ...(page.width && page.height
        ? { width: page.width, height: page.height }
        : {}),
      bytes: sizeOf(file),
    };
  });
  return {
    version: 1,
    ...chapter,
    sizeBytes: manifestPages.reduce((sum, page) => sum + page.bytes, 0),
    pages: manifestPages,
  };
};

/** The reader's page list from a manifest. */
export const manifestPages = (manifest: ChapterManifest): ReaderPage[] =>
  manifest.pages.map((page) => ({
    number: page.n,
    ...(typeof page.p === "number" ? { page: page.p } : {}),
    ...(manifest.chapterVersion ? { version: manifest.chapterVersion } : {}),
    fileName: page.fileName,
    mediaType: page.mediaType,
    ...(page.width && page.height
      ? { width: page.width, height: page.height }
      : {}),
  }));

export const parseManifest = (text: string): ChapterManifest | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null) return undefined;
    const manifest = value as ChapterManifest;
    if (
      manifest.version !== 1 ||
      typeof manifest.bookId !== "string" ||
      !Array.isArray(manifest.pages)
    ) {
      return undefined;
    }
    return manifest;
  } catch {
    return undefined;
  }
};
