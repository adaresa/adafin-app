import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQuery } from "@tanstack/react-query";
import { ADAFIN_CLIENT_NAME, ADAFIN_SOURCE_URL } from "@/constants/Identity";
import { useSettings } from "@/utils/atoms/settings";
import { markExpectedError } from "@/utils/errors";

const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";

/** Wikidata property for an IMDb ID — the bridge from a Jellyfin item. */
const P_IMDB_ID = "P345";

const STALE_TIME_MS = 24 * 60 * 60 * 1000;

/** Wikimedia asks that clients identify themselves. */
const USER_AGENT = `${ADAFIN_CLIENT_NAME} (${ADAFIN_SOURCE_URL})`;

const SEARCH_TIMEOUT_MS = 15000;
const SPARQL_TIMEOUT_MS = 30000;

const DEFAULT_RETRY_DELAY_MS = 2000;
/** Wikimedia's Retry-After can be generous; do not sit on a query forever. */
const MAX_RETRY_DELAY_MS = 60000;

interface WikidataError extends Error {
  retryAfterMs?: number;
}

function wikidataError(message: string, retryAfterMs?: number): WikidataError {
  const error: WikidataError = new Error(message);
  error.retryAfterMs = retryAfterMs;
  // A decoration from a third party: 429s are Wikimedia throttling, 403s its
  // UA policy. Still thrown, for React Query's Retry-After retry.
  return markExpectedError(error);
}

function retryAfterMs(response: Response): number | undefined {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

export interface WikidataAwards {
  /** Across every award body Wikidata knows about. */
  wins: number;
  /** Nominations that did not become wins. */
  nominations: number;
  oscarWins: number;
  oscarNominations: number;
}

/**
 * Throws on failure rather than answering null: a throttled response must not
 * read as "this title won nothing". Only a real absence of data is null.
 */
async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/sparql-results+json",
        "User-Agent": USER_AGENT,
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw wikidataError(
        `Wikidata responded ${response.status}`,
        retryAfterMs(response),
      );
    }
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

async function findEntityId(imdbId: string): Promise<string | null> {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: `haswbstatement:${P_IMDB_ID}=${imdbId}`,
    srnamespace: "0",
    srlimit: "1",
    format: "json",
    // Required for CORS on the web and desktop builds.
    origin: "*",
  });
  const response = await fetchWithTimeout(
    `${WIKIDATA_API}?${params}`,
    SEARCH_TIMEOUT_MS,
  );
  const body = await response.json();
  // MediaWiki reports its own errors with a 200.
  if (body?.error) {
    throw wikidataError(`Wikidata error: ${body.error.code ?? "unknown"}`);
  }
  const title = body?.query?.search?.[0]?.title;
  return typeof title === "string" ? title : null;
}

/**
 * Every award tied to this title, won or nominated. The `pq:P1686` ("for
 * work") branches count the craft Oscars recorded against the person rather
 * than the film. Oscar-ness is structural (part of or instance of the Academy
 * Awards), not label matching.
 */
const awardsQuery = (
  entityId: string,
) => `SELECT DISTINCT ?type ?award ?isOscar WHERE {
  { wd:${entityId} p:P166 ?s . ?s ps:P166 ?award . BIND("won" AS ?type) }
  UNION { wd:${entityId} p:P1411 ?s . ?s ps:P1411 ?award . BIND("nom" AS ?type) }
  UNION { ?w p:P166 ?s . ?s ps:P166 ?award ; pq:P1686 wd:${entityId} . BIND("won" AS ?type) }
  UNION { ?w p:P1411 ?s . ?s ps:P1411 ?award ; pq:P1686 wd:${entityId} . BIND("nom" AS ?type) }
  BIND(EXISTS { ?award (wdt:P361|wdt:P31) wd:Q19020 } AS ?isOscar)
}`;

interface SparqlBinding {
  type?: { value?: string };
  award?: { value?: string };
  isOscar?: { value?: string };
}

async function fetchWikidataAwards(
  imdbId: string,
): Promise<WikidataAwards | null> {
  const entityId = await findEntityId(imdbId);
  if (!entityId) return null;
  // The id goes straight into a query: only a Q-number.
  if (!/^Q\d+$/.test(entityId)) return null;

  const params = new URLSearchParams({ query: awardsQuery(entityId) });
  const response = await fetchWithTimeout(
    `${WIKIDATA_SPARQL}?${params}`,
    SPARQL_TIMEOUT_MS,
  );
  const body = await response.json();
  const bindings: SparqlBinding[] = body?.results?.bindings ?? [];

  const won = new Set<string>();
  const nominated = new Set<string>();
  const oscars = new Set<string>();
  for (const row of bindings) {
    const award = row.award?.value;
    if (!award) continue;
    if (row.isOscar?.value === "true") oscars.add(award);
    if (row.type?.value === "won") won.add(award);
    else if (row.type?.value === "nom") nominated.add(award);
  }
  // Wikidata often records both the nomination and the win.
  for (const award of won) nominated.delete(award);

  if (won.size === 0 && nominated.size === 0) return null;

  const countOscars = (set: Set<string>) =>
    [...set].filter((award) => oscars.has(award)).length;

  return {
    wins: won.size,
    nominations: nominated.size,
    oscarWins: countOscars(won),
    oscarNominations: countOscars(nominated),
  };
}

/**
 * Award and Oscar status for an item, from Wikidata. Null rather than an error
 * when the lookup is off, there is no IMDb id or award, or a request fails.
 */
export function useWikidataAwards(item?: BaseItemDto | null) {
  const { settings } = useSettings();

  const imdbId = item?.ProviderIds?.Imdb;
  const isSupportedType = item?.Type === "Movie" || item?.Type === "Series";
  // Off stops the request, not just the badge. Unset counts as on.
  const lookupEnabled = settings?.wikidataAwardsEnabled !== false;
  const enabled = Boolean(lookupEnabled && imdbId && isSupportedType);

  const { data } = useQuery({
    queryKey: ["wikidata", "awards", imdbId],
    enabled,
    staleTime: STALE_TIME_MS,
    // One retry, after the Retry-After Wikimedia asked for. No awards is a
    // successful null, never retried.
    retry: 1,
    retryDelay: (_attempt, error: WikidataError) =>
      Math.min(
        error?.retryAfterMs ?? DEFAULT_RETRY_DELAY_MS,
        MAX_RETRY_DELAY_MS,
      ),
    queryFn: () => fetchWikidataAwards(imdbId as string),
  });

  // `enabled: false` still returns cached data, so the badge would stay up.
  return lookupEnabled ? (data ?? null) : null;
}
