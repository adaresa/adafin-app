/**
 * Why a page image failed. The native image loader only says that it failed,
 * so the reader asks the server once more through the session, which tells a
 * lost session (renewed there, app-v1-spec §2.1) from an outage, a removed
 * chapter and a refused one. Only failed pages are probed.
 */
import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/ManhwaSession";

export type PageFailure =
  /** Worth another try: an outage, a network error, or nothing wrong now. */
  | { kind: "retry"; retryAfterMs?: number }
  /** No usable session; the reader shows the access state instead. */
  | { kind: "session" }
  /** 404: the book was removed or re-analysed on the server. */
  | { kind: "chapter_changed" }
  /** 403: the reading service refuses this title. */
  | { kind: "no_access" };

export const classifyPageStatus = (status: number): PageFailure => {
  if (status === 404) return { kind: "chapter_changed" };
  if (status === 403) return { kind: "no_access" };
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
 * Asks for the page's headers only. The session renews itself on a 401, so a
 * retry after this one carries the new session.
 */
export const probePage = async (
  request: Request,
  url: string,
): Promise<PageFailure> => {
  try {
    const response = await request(url, { method: "HEAD" });
    return classifyPageStatus(response.status);
  } catch (error) {
    return classifyPageError(error);
  }
};
