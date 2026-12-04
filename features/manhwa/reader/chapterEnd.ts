import type { Chapter } from "@/features/manhwa/api/chapters";

/** "downloads": the chapters on the device, which can't say if more exist. */
export type ChapterSource = "server" | "downloads";

export type ChapterEnd =
  | { kind: "next"; chapter: Chapter; downloaded: boolean }
  | { kind: "caught_up" }
  | { kind: "end_of_downloads" }
  /** The chapter list did not load: only the way back. */
  | { kind: "unknown" };

export const chapterEnd = ({
  chapter,
  next,
  source,
  isDownloaded,
}: {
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
