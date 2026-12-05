import {
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import { normalizeTitle } from "@/features/search/model";
import type { RequestState } from "@/features/search/requestStatus";
import type { Catalog, ManhwaRequest, RequestableTitle } from "./api";

/** Where a title stands, as the reader sees it. */
export type ManhwaRequestState =
  | "none"
  | "requested"
  | "adding"
  | "inLibrary"
  | "failed";

export interface TitleStanding {
  state: ManhwaRequestState;
  /** The Read series to open, once the library has it. */
  seriesId?: string;
}

/** Read's series by normalized title: the server's groups and Read's series share their folder's name. */
export const readableSeries = (
  series: readonly { id: string; title: string }[],
): Map<string, string> =>
  new Map(series.map((entry) => [normalizeTitle(entry.title), entry.id]));

// The catalog folds a title's editions into one group with one request, under
// the group's id: a title found under a sibling edition's id matches it too.
export const titleStanding = (
  title: Pick<RequestableTitle, "id" | "title"> & { tracked?: boolean },
  catalog: Catalog | undefined,
  readable: Map<string, string>,
): TitleStanding => {
  const group = catalog?.library.find(
    (entry) => entry.id === title.id || entry.editionIds.includes(title.id),
  );
  const ids = new Set([title.id, ...(group ? [group.id] : [])]);
  const request = catalog?.requests.find((entry) => ids.has(entry.id));
  // A name alone is not enough: another series may share it. Only a title the
  // server tracks or was asked for is looked up in Read's library.
  const known = Boolean(group || request || title.tracked);
  const seriesId = known
    ? (readable.get(normalizeTitle(group?.title ?? title.title)) ??
      (request ? readable.get(normalizeTitle(request.title)) : undefined))
    : undefined;
  if (seriesId) return { state: "inLibrary", seriesId };
  // Tracked: its chapters are on their way to the library.
  if (group || title.tracked) return { state: "adding" };
  switch (request?.status) {
    case "queued":
      return { state: "requested" };
    case "checking":
    case "tracking":
      return { state: "adding" };
    case "failed":
      return { state: "failed" };
    default:
      return { state: "none" };
  }
};

/** The pill's tone, borrowed from Seerr's statuses. */
export const PILL_TONE: Record<
  Exclude<ManhwaRequestState, "none">,
  RequestState
> = {
  requested: "requested",
  adding: "approved",
  inLibrary: "available",
  failed: "failed",
};

/** The caller's own requests, newest first. */
export const myRequests = (catalog: Catalog | undefined): ManhwaRequest[] =>
  (catalog?.requests ?? [])
    .filter((entry) => entry.mine)
    .sort((a, b) => b.requestedAt - a.requestedAt);

/** While one of these is moving, the catalog is asked again. */
export const settling = (catalog: Catalog | undefined): boolean =>
  myRequests(catalog).some(
    (entry) => entry.status === "queued" || entry.status === "checking",
  );

/** The next poll's delay: none after an error, off screen or once stopped. */
export const nextPoll = (
  state: { status: string; data?: unknown },
  moving: boolean,
  { focused, stopped }: { focused: boolean; stopped: boolean },
  interval: number,
): number | false =>
  state.status !== "error" && moving && focused && !stopped ? interval : false;

export type RequestProblem = "limit" | "refused" | "unavailable" | "failed";

/** What went wrong, in the words the screen has for it. */
export const requestProblem = (error: unknown): RequestProblem => {
  if (error instanceof ManhwaUnavailableError) return "unavailable";
  if (error instanceof ManhwaHttpError) {
    if (error.status === 429) return "limit";
    if (error.status >= 400 && error.status < 500 && error.status !== 401) {
      return "refused";
    }
  }
  return "failed";
};

const SERIES_STATUSES: Record<string, string> = {
  ONGOING: "ongoing",
  COMPLETED: "completed",
  PUBLISHING_FINISHED: "completed",
  ON_HIATUS: "hiatus",
  CANCELLED: "cancelled",
};

/** The source's status word as a translation key's last part; undefined for one with no wording. */
export const seriesStatusKey = (status: string): string | undefined =>
  SERIES_STATUSES[status];
