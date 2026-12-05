// The native image loader only says a page failed, so the reader asks the
// server once more through the session to learn why.
import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";

export type PageFailure =
  | { kind: "retry"; retryAfterMs?: number }
  /** No usable session; the reader shows the access state instead. */
  | { kind: "session" }
  /** 404: removed or re-analysed on the server. */
  | { kind: "chapter_changed" }
  | { kind: "no_access" }
  | { kind: "unreadable" };

/** Ends the chapter rather than one page. */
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

/** A whole GET: the plugin answers GET only, and a tile is small. */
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
