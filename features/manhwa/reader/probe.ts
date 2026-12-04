/**
 * Why a page image failed. The native image loader only says that it failed,
 * so the reader asks the server once more through the session, which tells a
 * lost session from an outage, a changed chapter and a refused one. Only
 * failed pages are probed.
 */
import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";

export type PageFailure =
  /** Worth another try: an outage, a network error, or nothing wrong now. */
  | { kind: "retry"; retryAfterMs?: number }
  /** No usable session; the reader shows the access state instead. */
  | { kind: "session" }
  /** 404: the book was removed or re-analysed on the server. */
  | { kind: "chapter_changed" }
  /** 403: the reading service refuses this title. */
  | { kind: "no_access" }
  /** 422: the server cannot read this chapter's file. */
  | { kind: "unreadable" };

/** A failure that ends the chapter rather than one page. */
export type ChapterFailure = "chapter_changed" | "no_access" | "unreadable";

export const isChapterFailure = (
  failure: PageFailure,
): failure is { kind: ChapterFailure } =>
  failure.kind === "chapter_changed" ||
  failure.kind === "no_access" ||
  failure.kind === "unreadable";

const classifyPageStatus = (status: number): PageFailure => {
  if (status === 404) return { kind: "chapter_changed" };
  if (status === 403) return { kind: "no_access" };
  if (status === 422) return { kind: "unreadable" };
  return { kind: "retry" };
};

export const classifyPageError = (error: unknown): PageFailure => {
  if (error instanceof ManhwaUnavailableError) {
    return { kind: "retry", retryAfterMs: error.retryAfterMs };
  }
  if (error instanceof ManhwaAccessError) return { kind: "session" };
  if (error instanceof ManhwaHttpError) {
    return error.status === 401
      ? { kind: "session" }
      : classifyPageStatus(error.status);
  }
  return { kind: "retry" };
};

type Request = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Asks for the page again, whole: the plugin answers GET only, and a tile is
 * a few hundred kilobytes, asked again only after it failed.
 */
export const probePage = async (
  request: Request,
  url: string,
): Promise<PageFailure> => {
  try {
    const response = await request(url, { method: "GET" });
    return classifyPageStatus(response.status);
  } catch (error) {
    return classifyPageError(error);
  }
};
