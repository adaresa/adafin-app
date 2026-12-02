/**
 * What the end of a chapter offers (design brief §4.6, M14): the next
 * chapter, or "You're caught up" with the wave mark. Pure, pinned by
 * `chapterEnd.test.ts`; the card only draws it.
 */
import type { Chapter } from "@/features/manhwa/api/chapters";

/**
 * Where the reader's chapter list came from: the server's whole list, or,
 * without a session, the chapters on the device (which may skip numbers and
 * cannot say whether the series has more).
 */
export type ChapterSource = "server" | "downloads";

export type ChapterEnd =
  /** Go on to `chapter`; `downloaded` says it reads without a connection. */
  | { kind: "next"; chapter: Chapter; downloaded: boolean }
  /** The server has nothing after this chapter. */
  | { kind: "caught_up" }
  /** Offline, and no downloaded chapter comes after this one. */
  | { kind: "end_of_downloads" }
  /** The chapter list did not load: only the way back. */
  | { kind: "unknown" };

export const chapterEnd = ({
  chapter,
  next,
  source,
  isDownloaded,
}: {
  /** The chapter being read, as the list has it; undefined if it is not in it. */
  chapter: Chapter | undefined;
  next: Chapter | undefined;
  source: ChapterSource;
  isDownloaded: (bookId: string) => boolean;
}): ChapterEnd => {
  if (!chapter) return { kind: "unknown" };
  if (next) {
    return {
      kind: "next",
      chapter: next,
      // Offline, the list holds only chapters on the device.
      downloaded: source === "downloads" || isDownloaded(next.id),
    };
  }
  return source === "server"
    ? { kind: "caught_up" }
    : { kind: "end_of_downloads" };
};
