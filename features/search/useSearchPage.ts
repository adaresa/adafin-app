import type { Href } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  MY_REQUESTS_PREVIEW,
  SEARCH_DEBOUNCE_MS,
  SEARCH_SECTION_SHOWN,
} from "@/constants/Search";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import {
  type ManhwaRequestTarget,
  useManhwaRequestSheet,
} from "@/features/manhwa/requests/ManhwaRequestSheet";
import { useManhwaRequests } from "@/features/manhwa/requests/queries";
import {
  manhwaLimiter,
  manhwaTabVisibleAtom,
} from "@/features/manhwa/session/state";
import { networks, studios } from "@/features/seerr/data";
import { canRequestAnything } from "@/features/seerr/requests";
import { MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { serverKey } from "@/utils/capabilities/parse";
import { fromManhwaSeries } from "@/utils/media/fromManhwa";
import { companyTiles } from "./companyTiles";
import { searchSections } from "./gating";
import {
  type GenreMedia,
  genreTileImageSize,
  searchCompanyHref,
  searchGenreHref,
} from "./genres";
import {
  itemInScope,
  type SearchScope,
  type SeerrTitle,
  scopeShows,
  seerrInScope,
} from "./model";
import { requestsInScope } from "./myRequests";
import {
  addRecent,
  recentSearchesAtom,
  removeRecent,
  updateRecentAtom,
} from "./recent";
import { jellyfinRows, targetOf } from "./resultRows";
import { useDebouncedValue } from "./useDebouncedValue";
import { useRequestSheet } from "./useRequestSheet";
import {
  useAddSearch,
  useDiscover,
  useGenres,
  useMoreSearch,
  useReadSearch,
  useWatchSearch,
} from "./useSearchData";
import { useYourRequests } from "./useYourRequests";

const GENRE_SHELF_TITLE: Record<GenreMedia, string> = {
  [MediaType.MOVIE]: "adafin.search.movie_genres",
  [MediaType.TV]: "adafin.search.show_genres",
};

/** What Search shows for its text and scope, and what its parts do; the page draws it. */
export function useSearchPage({
  q,
  imageWidth,
  hideUnrequestable = false,
}: {
  /** A search handed in with the address. */
  q?: string;
  /** How wide a result's picture is asked for. */
  imageWidth: number;
  /** Leave out what isn't in the library for an account that can request nothing. */
  hideUnrequestable?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const manhwaVisible = useAtomValue(manhwaTabVisibleAtom);
  const { session } = useManhwaContext();
  // Resolved as the request queries resolve it: the server's flag, this build
  // and the server's own origin.
  const manhwaRequests = useManhwaRequests();
  const { seerrApi, seerrUser } = useSeerr();
  const { isConnected, serverConnected } = useNetworkStatus();
  const online = isConnected && serverConnected !== false;

  const sections = searchSections({
    seerr: Boolean(seerrApi),
    manhwa: manhwaVisible,
    manhwaRequests: Boolean(manhwaRequests.base),
    online,
    libraryOnly:
      hideUnrequestable && !canRequestAnything(seerrUser?.permissions ?? 0),
  });

  const [text, setText] = useState(q ?? "");
  const [scope, setScope] = useState<SearchScope>("all");
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  // Clearing the field shows the start page at once, not after the pause.
  const query = text.trim() === "" ? "" : debounced;
  const effectiveScope = sections.scopes.includes(scope) ? scope : "all";
  const show = scopeShows(effectiveScope);

  const owner = `${api?.basePath ? serverKey(api.basePath) : ""}|${user?.Id ?? ""}`;
  const recent = useAtomValue(recentSearchesAtom)[owner] ?? [];
  const updateRecent = useSetAtom(updateRecentAtom);
  const remember = useCallback(
    (value: string) =>
      updateRecent({ owner, change: (list) => addRecent(list, value) }),
    [owner, updateRecent],
  );

  const placeholder = manhwaVisible
    ? t("adafin.search.placeholder_all")
    : t("adafin.search.placeholder");

  const watch = useWatchSearch(query, sections.watch && show.watch);
  const more = useMoreSearch(query, sections.watch && show.watch);
  const read = useReadSearch(query, sections.read && show.read);
  const libraryIds = useMemo(
    () => new Set(watch.titles.map((item) => item.Id ?? "")),
    [watch.titles],
  );
  const add = useAddSearch(query, sections.addTitles && show.watch, libraryIds);
  const discover = useDiscover(sections.discover && query === "");
  const genreRows = useGenres(sections.discover && query === "");
  const requests = useYourRequests(sections.yourRequests);
  const requestSheet = useRequestSheet();
  const manhwaSheet = useManhwaRequestSheet();

  const manhwaOptions = useMemo(
    () => ({
      t,
      imageHeaders: (uri: string) => session?.imageHeaders(uri),
      admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
    }),
    [t, session],
  );

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => setExpanded({}), [query]);
  const shown = <T>(key: string, items: T[]) =>
    expanded[key] ? items : items.slice(0, SEARCH_SECTION_SHOWN);

  const studioShelf = useMemo(
    () => ({
      tiles: companyTiles(studios, seerrApi),
      onOpen: (key: string) => {
        const studio = studios.find(({ id }) => String(id) === key);
        if (studio) router.push(searchCompanyHref(MediaType.MOVIE, studio));
      },
    }),
    [seerrApi, router],
  );
  const networkShelf = useMemo(
    () => ({
      tiles: companyTiles(networks, seerrApi),
      onOpen: (key: string) => {
        const network = networks.find(({ id }) => String(id) === key);
        if (network) router.push(searchCompanyHref(MediaType.TV, network));
      },
    }),
    [seerrApi, router],
  );

  const open = (href: Href) => {
    if (query) remember(query);
    router.push(href);
  };
  const openSeerr = (title: SeerrTitle) => {
    if (query) remember(query);
    requestSheet.open(targetOf(title));
  };
  const openManhwa = (target: ManhwaRequestTarget) => {
    if (query) remember(query);
    manhwaSheet.open(target);
  };

  const cardOptions = { api, t, posterWidth: imageWidth };
  const watchRows = jellyfinRows(
    watch.titles.filter((item) => itemInScope(item, show)),
    cardOptions,
  );
  const episodeRows = show.shows
    ? jellyfinRows(watch.episodes, cardOptions)
    : [];
  const readRows = show.read
    ? read.series.map((series) => ({
        series,
        card: fromManhwaSeries(series, manhwaOptions),
      }))
    : [];
  // People, collections and music belong to no one medium: All only.
  const moreRows = effectiveScope === "all" ? more.items : [];
  const addRows = add.titles.filter((title) =>
    seerrInScope(title.mediaType, show),
  );
  // Seerr's films and shows only: none at all on the Manhwa chip, where a
  // trending row still loading drew a skeleton that never filled.
  const discoverRows = (show.watch ? discover : [])
    .filter((row) => !row.media || seerrInScope(row.media, show))
    .map((row) => ({
      ...row,
      titles: row.titles.filter((title) => seerrInScope(title.mediaType, show)),
    }));
  const genreShelves = genreRows
    .filter((row) => seerrInScope(row.media, show))
    .map(({ media, genres, loading }) => ({
      media,
      loading,
      title: t(GENRE_SHELF_TITLE[media]),
      tiles: genres.map((genre) => ({
        key: String(genre.id),
        name: genre.name,
        image: {
          uri: seerrApi?.imageProxy(
            genre.backdrops?.[0],
            genreTileImageSize(genre.id),
          ),
        },
      })),
      onOpen: (key: string) => {
        const genre = genres.find(({ id }) => String(id) === key);
        if (genre) router.push(searchGenreHref(media, genre));
      },
    }));
  // Trending mixes films and shows: its page keeps the chip's.
  const onlyMedia =
    effectiveScope === "movies"
      ? MediaType.MOVIE
      : effectiveScope === "shows"
        ? MediaType.TV
        : undefined;

  const libraryCount =
    watchRows.length + episodeRows.length + readRows.length + moreRows.length;
  const waiting =
    (show.watch && (watch.loading || add.loading)) ||
    (show.read && read.loading);
  const addManhwa = sections.addManhwa && show.read;
  const nothing = libraryCount === 0 && addRows.length === 0 && !addManhwa;

  // The scope chips apply here too: Watch's films and shows, Read's manhwa.
  const requestRows = sections.yourRequests
    ? requestsInScope(requests.entries, show).slice(0, MY_REQUESTS_PREVIEW)
    : [];
  const startEmpty =
    recent.length === 0 &&
    !(sections.discover && show.watch) &&
    !addManhwa &&
    requestRows.length === 0;

  return {
    ready: sections.downloadsOnly || Boolean(api),
    /** Nothing but the downloads can be searched. */
    offline: sections.downloadsOnly,
    api,
    sections,
    manhwaVisible,
    text,
    setText,
    placeholder,
    query,
    scope: effectiveScope,
    setScope,
    onlyMedia,
    recent,
    remember,
    forget: (entry: string) =>
      updateRecent({ owner, change: (list) => removeRecent(list, entry) }),
    forgetAll: () => updateRecent({ owner, change: () => [] }),

    requestRows,
    discoverRows,
    genreShelves,
    studioShelf,
    networkShelf,
    startEmpty,

    watchRows,
    episodeRows,
    readRows,
    moreRows,
    addRows,
    addManhwa,
    libraryCount,
    waiting,
    failed: watch.failed,
    retry: () => watch.refetch(),
    /** Every part has answered, with nothing. */
    empty: !waiting && !watch.fetching && nothing && !watch.failed,
    expanded,
    expand: (key: string) => setExpanded((e) => ({ ...e, [key]: true })),
    shown,

    open,
    openSeerr,
    openManhwa,
    openRequest: requestSheet.open,
    sheets: { seerr: requestSheet.sheet, manhwa: manhwaSheet.sheet },
  };
}
