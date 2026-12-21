// Manhwa requests (the server's `manhwaRequests` feature, api 1): find a series
// in the server's catalogue and ask the server to add it. Read defensively,
// like api 2: an entry without an id or title is skipped.
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import type { ManhwaRequestsFeature } from "@/utils/capabilities/parse";

export const BROWSE_MODES = ["popular", "latest", "new"] as const;
export type BrowseMode = (typeof BROWSE_MODES)[number];

/** A genre of the server's catalogue, `cover` a title that shows it. */
export interface ManhwaGenre {
  name: string;
  count: number;
  cover?: number;
}

export interface ManhwaGenres {
  genres: ManhwaGenre[];
  /** The server is still fetching its catalogue: ask again shortly. */
  loading: boolean;
}

export interface RequestableTitle {
  id: number;
  title: string;
  description: string;
  genres: string[];
  author: string;
  /** The catalogue's own word (ONGOING, COMPLETED, …); empty when unknown. */
  status: string;
  chapters: number;
  /** The server already tracks it. */
  tracked: boolean;
}

export type SourceState = "loading" | "done" | "failed";

export interface Listing {
  items: RequestableTitle[];
  more: boolean;
  /** The server is still fetching: ask again shortly. */
  loading: boolean;
  /** Nothing answered and there is nothing saved to show. */
  unavailable: boolean;
  /**
   * A search's progress through the server's catalogue: one state per part,
   * in the order they answered; empty for a listing or a server that doesn't
   * say.
   */
  sources: SourceState[];
}

export type ManhwaJobStatus = "queued" | "checking" | "tracking" | "failed";

export interface ManhwaRequest {
  id: number;
  title: string;
  status: ManhwaJobStatus;
  /** Unix seconds; 0 when the server sent none. */
  requestedAt: number;
  mine: boolean;
}

export interface TrackedSeries {
  id: number;
  title: string;
  editionIds: number[];
}

export interface Catalog {
  library: TrackedSeries[];
  requests: ManhwaRequest[];
}

const JOB_STATUSES: readonly string[] = [
  "queued",
  "checking",
  "tracking",
  "failed",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const id = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : undefined;

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

/**
 * Where the feature's routes are, only on the signed-in server's own origin:
 * every call carries the Jellyfin token, which must never go anywhere else.
 */
export const requestsBaseUrl = (
  feature: ManhwaRequestsFeature | undefined,
  serverUrl: string | undefined,
): string | undefined => {
  if (!feature || !serverUrl) return;
  try {
    const base = new URL(feature.baseUrl);
    return base.origin === new URL(serverUrl).origin
      ? feature.baseUrl.replace(/\/+$/, "")
      : undefined;
  } catch {
    return;
  }
};

export const parseTitle = (value: unknown): RequestableTitle | undefined => {
  if (!isRecord(value)) return;
  const titleId = id(value.id);
  const title = text(value.title);
  if (!titleId || !title) return;
  const status = text(value.status);
  return {
    id: titleId,
    title,
    description: text(value.description),
    genres: Array.isArray(value.genres)
      ? value.genres.filter(
          (genre): genre is string => typeof genre === "string",
        )
      : [],
    author: text(value.author),
    status: status === "UNKNOWN" ? "" : status,
    chapters: count(value.chapters),
    tracked: value.inLibrary === true,
  };
};

const SOURCE_STATES: readonly string[] = ["loading", "done", "failed"];

export const parseListing = (body: unknown): Listing => {
  const record = isRecord(body) ? body : {};
  const items = Array.isArray(record.items) ? record.items : [];
  return {
    items: items
      .map(parseTitle)
      .filter((entry): entry is RequestableTitle => entry !== undefined),
    more: record.more === true,
    loading: record.loading === true,
    unavailable: record.unavailable === true,
    sources: (Array.isArray(record.sources) ? record.sources : [])
      .map((source) => (isRecord(source) ? text(source.state) : ""))
      .filter((state): state is SourceState => SOURCE_STATES.includes(state)),
  };
};

export const parseGenres = (body: unknown): ManhwaGenres => {
  const record = isRecord(body) ? body : {};
  return {
    genres: (Array.isArray(record.genres) ? record.genres : [])
      .filter(isRecord)
      .map((genre) => ({
        name: text(genre.name),
        count: count(genre.count),
        cover: id(genre.cover),
      }))
      .filter((genre) => genre.name !== ""),
    loading: record.loading === true,
  };
};

export const parseRequest = (value: unknown): ManhwaRequest | undefined => {
  if (!isRecord(value)) return;
  const requestId = id(value.id);
  const title = text(value.title);
  const status = text(value.status);
  if (!requestId || !title || !JOB_STATUSES.includes(status)) return;
  return {
    id: requestId,
    title,
    status: status as ManhwaJobStatus,
    requestedAt: count(value.requestedAt),
    mine: value.mine === true,
  };
};

export const parseCatalog = (body: unknown): Catalog => {
  const record = isRecord(body) ? body : {};
  const library = (Array.isArray(record.library) ? record.library : [])
    .map((value): TrackedSeries | undefined => {
      if (!isRecord(value)) return undefined;
      const seriesId = id(value.id);
      const title = text(value.title);
      if (!seriesId || !title) return undefined;
      const editions = Array.isArray(value.editionIds) ? value.editionIds : [];
      return {
        id: seriesId,
        title,
        editionIds: editions
          .map(id)
          .filter((entry): entry is number => entry !== undefined),
      };
    })
    .filter((entry): entry is TrackedSeries => entry !== undefined);
  const requests = (Array.isArray(record.requests) ? record.requests : [])
    .map(parseRequest)
    .filter((entry): entry is ManhwaRequest => entry !== undefined);
  return { library, requests };
};

const query = (params: Record<string, string | number>) =>
  Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join("&");

export const requestUrls = (base: string) => ({
  catalog: `${base}/catalog`,
  search: (text: string, page = 1) =>
    `${base}/search?${query({ source: "all", q: text, page })}`,
  browse: (mode: BrowseMode, genre?: string, page = 1) =>
    `${base}/browse?${query(genre ? { mode, page, genre } : { mode, page })}`,
  genres: `${base}/browse?mode=genres`,
  details: (titleId: number) => `${base}/details?${query({ id: titleId })}`,
  cover: (titleId: number) => `${base}/cover?${query({ id: titleId })}`,
  request: `${base}/request`,
});

export const fetchCatalog = async (
  session: ManhwaTransport,
  base: string,
  signal?: AbortSignal,
): Promise<Catalog> =>
  parseCatalog(
    await session.requestJson(requestUrls(base).catalog, { signal }),
  );

export const fetchListing = async (
  session: ManhwaTransport,
  url: string,
  signal?: AbortSignal,
): Promise<Listing> => parseListing(await session.requestJson(url, { signal }));

export const fetchGenres = async (
  session: ManhwaTransport,
  base: string,
  signal?: AbortSignal,
): Promise<ManhwaGenres> =>
  parseGenres(await session.requestJson(requestUrls(base).genres, { signal }));

export const fetchDetails = async (
  session: ManhwaTransport,
  base: string,
  titleId: number,
  signal?: AbortSignal,
): Promise<{ item?: RequestableTitle; loading: boolean }> => {
  const body = await session.requestJson(requestUrls(base).details(titleId), {
    signal,
  });
  const record = isRecord(body) ? body : {};
  return { item: parseTitle(record.item), loading: record.loading === true };
};

export const sendRequest = async (
  session: ManhwaTransport,
  base: string,
  titleId: number,
): Promise<ManhwaRequest | undefined> =>
  parseRequest(
    await session.requestJson(requestUrls(base).request, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mangaId: titleId }),
    }),
  );
