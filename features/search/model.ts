/**
 * Search's results as data (design brief §2, M13): how a title ranks against
 * what was typed, how Jellyfin's per-kind answers merge into Watch's list,
 * the bridge's series into Read's, and which of Seerr's results count as "not
 * in your library". Pure, so the order is tested without a server.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  MediaStatus,
  MediaType,
  type MovieResult,
  type Results,
  type TvResult,
} from "@/features/seerr/types";

/** What the scope chips choose. */
export type SearchScope = "all" | "watch" | "read";

/**
 * A title for comparing: lower case, accents and punctuation gone, spaces
 * single. "Amélie!" and "amelie" are the same word to someone typing.
 */
export const normalizeTitle = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** How well a title answers the query; lower is better. */
export enum MatchRank {
  Exact = 0,
  Prefix = 1,
  WordPrefix = 2,
  Contains = 3,
  /** Every word typed is in the title, in any order. */
  AllWords = 4,
  /** The server found it on something else: an original title, a tag. */
  Other = 5,
}

export const matchRank = (title: string, query: string): MatchRank => {
  const needle = normalizeTitle(query);
  const hay = normalizeTitle(title);
  if (!needle) return MatchRank.Other;
  if (hay === needle) return MatchRank.Exact;
  if (hay.startsWith(needle)) return MatchRank.Prefix;
  if (` ${hay}`.includes(` ${needle}`)) return MatchRank.WordPrefix;
  if (hay.includes(needle)) return MatchRank.Contains;
  const words = needle.split(" ");
  if (words.every((word) => hay.includes(word))) return MatchRank.AllWords;
  return MatchRank.Other;
};

/**
 * `items` by how well their title matches, keeping the source's order among
 * equals: Jellyfin's own relevance, which knows more than the title.
 */
export const rankByTitle = <T>(
  items: readonly T[],
  titleOf: (item: T) => string,
  query: string,
): T[] =>
  items
    .map((item, index) => ({
      item,
      index,
      rank: matchRank(titleOf(item), query),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);

export interface WatchAnswers {
  movies?: readonly BaseItemDto[];
  series?: readonly BaseItemDto[];
  episodes?: readonly BaseItemDto[];
}

export interface WatchResults {
  /** Films and shows in one list, best match first. */
  titles: BaseItemDto[];
  episodes: BaseItemDto[];
}

/**
 * Watch's results: films and shows ranked together (a title is a title,
 * whichever kind), each list's own order kept among equal matches, films
 * before shows at the same rank and place; episodes apart, ranked by their
 * own name, then their show's. An item in two answers appears once.
 */
export const mergeWatch = (
  answers: WatchAnswers,
  query: string,
): WatchResults => {
  const seen = new Set<string>();
  const once = (item: BaseItemDto) => {
    if (!item.Id || seen.has(item.Id)) return false;
    seen.add(item.Id);
    return true;
  };
  const tagged = [
    ...(answers.movies ?? []).map((item, index) => ({ item, index, kind: 0 })),
    ...(answers.series ?? []).map((item, index) => ({ item, index, kind: 1 })),
  ]
    .filter(({ item }) => once(item))
    .map((entry) => ({
      ...entry,
      rank: matchRank(entry.item.Name ?? "", query),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index || a.kind - b.kind);

  const episodes = (answers.episodes ?? [])
    .filter(once)
    .map((item, index) => ({
      item,
      index,
      rank: Math.min(
        matchRank(item.Name ?? "", query),
        matchRank(item.SeriesName ?? "", query) + 0.5,
      ),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);

  return {
    titles: tagged.map(({ item }) => item),
    episodes: episodes.map(({ item }) => item),
  };
};

/** Whether `title` holds every word of `query` (empty never matches). */
export const hasAllWords = (title: string, query: string): boolean => {
  const words = normalizeTitle(query).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const hay = normalizeTitle(title);
  return words.every((word) => hay.includes(word));
};

/**
 * Read's results: the bridge's series whose title holds every word typed,
 * best match first, the library's A to Z among equals. The library is on the
 * device already, so this is instant and needs no request.
 */
export const searchSeries = (
  series: readonly LibrarySeries[],
  query: string,
): LibrarySeries[] => {
  const found = series
    .filter((entry) => hasAllWords(entry.title, query))
    .sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
    );
  return rankByTitle(found, (entry) => entry.title, query);
};

export type SeerrTitle = MovieResult | TvResult;

export const isSeerrTitle = (result: Results): result is SeerrTitle =>
  result.mediaType === MediaType.MOVIE || result.mediaType === MediaType.TV;

export const seerrTitleName = (result: SeerrTitle): string =>
  (result.mediaType === MediaType.MOVIE
    ? (result as MovieResult).title
    : (result as TvResult).name) ?? "";

/**
 * Seerr's results worth offering to add: films and shows (no people) the
 * library does not hold in full. A title Seerr reports available, or whose
 * Jellyfin id is among the library's own results, is already in Watch; a
 * partly available show stays, for its missing seasons. Seerr's order is
 * kept (its popularity), each title once.
 */
export const notInLibrary = (
  results: readonly Results[] | undefined,
  libraryIds: ReadonlySet<string>,
  limit: number,
): SeerrTitle[] => {
  const seen = new Set<string>();
  const out: SeerrTitle[] = [];
  for (const result of results ?? []) {
    if (!isSeerrTitle(result)) continue;
    const key = `${result.mediaType}:${result.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const media = result.mediaInfo;
    if (media?.status === MediaStatus.AVAILABLE) continue;
    if (media?.jellyfinMediaId && libraryIds.has(media.jellyfinMediaId)) {
      if (media.status !== MediaStatus.PARTIALLY_AVAILABLE) continue;
    }
    out.push(result);
    if (out.length >= limit) break;
  }
  return out;
};

/** Which result sections a scope shows. */
export const scopeShows = (
  scope: SearchScope,
): { watch: boolean; read: boolean } => ({
  watch: scope !== "read",
  read: scope !== "watch",
});
