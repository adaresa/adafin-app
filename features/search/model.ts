import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  MediaStatus,
  MediaType,
  type MovieResult,
  type Results,
  type TvResult,
} from "@/features/seerr/types";

/** Search's chips: every medium, films, shows or manhwa. */
export type SearchScope = "all" | "movies" | "shows" | "manhwa";

// "Amélie!" and "amelie" are the same word to someone typing.
export const normalizeTitle = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export enum MatchRank {
  Exact = 0,
  Prefix = 1,
  WordPrefix = 2,
  Contains = 3,
  AllWords = 4,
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

// Stable: among equals the source's order (Jellyfin's relevance) is kept.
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
  titles: BaseItemDto[];
  episodes: BaseItemDto[];
}

// Films and shows ranked together, films first at equal rank and place,
// episodes apart. An item in two answers appears once.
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

export const hasAllWords = (title: string, query: string): boolean => {
  const words = normalizeTitle(query).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const hay = normalizeTitle(title);
  return words.every((word) => hay.includes(word));
};

// Every word typed, best match first, A to Z among equals.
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

// Films and shows the library lacks in full; a partly available show stays
// for its missing seasons. Seerr's order (popularity) is kept.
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

/** What a scope lets through. `watch` is films or shows, `read` manhwa. */
export interface ScopeShows {
  movies: boolean;
  shows: boolean;
  watch: boolean;
  read: boolean;
}

export const scopeShows = (scope: SearchScope): ScopeShows => {
  const movies = scope === "all" || scope === "movies";
  const shows = scope === "all" || scope === "shows";
  return {
    movies,
    shows,
    watch: movies || shows,
    read: scope === "all" || scope === "manhwa",
  };
};

/** A Jellyfin film, show or episode the scope keeps; anything else only under All. */
export const itemInScope = (
  item: Pick<BaseItemDto, "Type">,
  show: ScopeShows,
): boolean =>
  item.Type === "Movie"
    ? show.movies
    : item.Type === "Series" || item.Type === "Episode"
      ? show.shows
      : show.movies && show.shows;

/** A Seerr title (or a request's type) the scope keeps. */
export const seerrInScope = (
  mediaType: string | undefined,
  show: ScopeShows,
): boolean =>
  mediaType === MediaType.MOVIE
    ? show.movies
    : mediaType === MediaType.TV
      ? show.shows
      : false;
