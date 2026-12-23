// Your requests: Seerr's films and shows and the server's manhwa requests in
// one list, newest first.
import type { ManhwaRequest } from "@/features/manhwa/requests/api";
import type { MediaRequest, MediaType } from "@/features/seerr/types";
import { type ScopeShows, seerrInScope } from "./model";

export type RequestEntry =
  | { kind: "seerr"; key: string; at: number; request: MediaRequest }
  | { kind: "manhwa"; key: string; at: number; request: ManhwaRequest };

/** The film or show a request is for; none while Seerr has yet to say. */
export const requestTitle = (
  request: MediaRequest,
): { mediaType: MediaType; tmdbId: number } | undefined => {
  const tmdbId = request.media?.tmdbId;
  const mediaType = request.type ?? request.media?.mediaType;
  if (typeof tmdbId !== "number" || !mediaType) return undefined;
  return { mediaType, tmdbId };
};

/** Which request services the list draws on: its caption and empty text say so. */
export type RequestKinds = "seerr" | "manhwa" | "both";

const seerrTime = (request: MediaRequest): number => {
  const at = request.createdAt ? Date.parse(request.createdAt) : Number.NaN;
  return Number.isFinite(at) ? at : 0;
};

/**
 * Both lists merged, newest first. Seerr's comes a page at a time, so until
 * its last page is in, a manhwa request older than its oldest loaded one
 * waits: it would otherwise jump down the list as pages load.
 */
export const mergeRequests = (
  seerr: readonly MediaRequest[],
  manhwa: readonly ManhwaRequest[],
  seerrComplete: boolean,
): RequestEntry[] => {
  const films: RequestEntry[] = seerr.map((request) => ({
    kind: "seerr",
    key: `seerr:${request.id}`,
    at: seerrTime(request),
    request,
  }));
  const oldest = Math.min(...films.map((entry) => entry.at));
  const series: RequestEntry[] = manhwa
    .map(
      (request): RequestEntry => ({
        kind: "manhwa",
        key: `manhwa:${request.id}`,
        at: request.requestedAt * 1000,
        request,
      }),
    )
    .filter((entry) => seerrComplete || entry.at >= oldest);
  return [...films, ...series].sort((a, b) => b.at - a.at);
};

/** Search's scope: films under Movies, shows under Shows, manhwa under Manhwa. */
export const requestsInScope = (
  entries: readonly RequestEntry[],
  show: ScopeShows,
): RequestEntry[] =>
  entries.filter((entry) =>
    entry.kind === "seerr"
      ? seerrInScope(entry.request.type ?? entry.request.media?.mediaType, show)
      : show.read,
  );

export const requestKinds = (offered: {
  seerr: boolean;
  manhwa: boolean;
}): RequestKinds | undefined =>
  offered.seerr && offered.manhwa
    ? "both"
    : offered.seerr
      ? "seerr"
      : offered.manhwa
        ? "manhwa"
        : undefined;

/** "Dec 5", with the year once it isn't this one's. */
export const requestDate = (
  at: number,
  now: number,
  locale?: string,
): string | undefined => {
  if (at <= 0) return undefined;
  const date = new Date(at);
  const thisYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    ...(thisYear ? {} : { year: "numeric" }),
  });
};
