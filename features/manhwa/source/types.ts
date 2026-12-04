/**
 * Where manhwa comes from: the Adafin plugin's api 2 (`api2.ts`). Everything
 * else in the app reads through it: the library, chapter lists, a chapter's
 * images, the requests that check a failed image, and reading progress, in
 * the app's own shapes (`LibrarySeries`, `Chapter`, `ReaderPage`,
 * `ProgressEntry`).
 */
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type {
  ProgressEntry,
  ProgressSendResult,
} from "@/features/manhwa/progress/progressQueue";
import type { ReaderPage } from "@/features/manhwa/reader/pages";
import type { PageFailure } from "@/features/manhwa/reader/probe";
import type { Limiter } from "@/features/manhwa/session/limiter";
import type {
  ManhwaAccess,
  ManhwaTransport,
} from "@/features/manhwa/session/transport";

export interface OpenSessionOptions {
  /** Jellyfin's whole `Authorization` header. */
  authorization: () => string | undefined;
  limiter: Limiter;
  gatewayHeaders: (url: string) => Record<string, string> | undefined;
  onAccess: (access: ManhwaAccess) => void;
}

export interface ManhwaSource {
  /** Changes when the server's routes do: the session is opened again. */
  readonly key: string;
  /** Requests at once, reader and downloads together. */
  readonly maxConcurrentRequests: number;
  openSession(options: OpenSessionOptions): ManhwaTransport;
  fetchLibrary(
    session: ManhwaTransport,
    signal?: AbortSignal,
  ): Promise<LibrarySeries[]>;
  /** Every chapter of a series, in reading order. */
  fetchChapters(
    session: ManhwaTransport,
    seriesId: string,
    signal?: AbortSignal,
  ): Promise<Chapter[]>;
  /** The images of a chapter, in strip order, with their sizes. */
  fetchPages(
    session: ManhwaTransport,
    chapterId: string,
    signal?: AbortSignal,
  ): Promise<ReaderPage[]>;
  /** Where a chapter's image list is asked for. */
  pagesUrl(chapterId: string): string;
  /** Where one image of the strip is fetched. */
  pageUrl(chapterId: string, page: ReaderPage): string;
  /** Asks the server again why an image failed. */
  probe(session: ManhwaTransport, url: string): Promise<PageFailure>;
  /** Sends one queued read; the queue reads the status. */
  sendProgress(
    session: ManhwaTransport,
    entry: ProgressEntry,
  ): Promise<ProgressSendResult>;
}
