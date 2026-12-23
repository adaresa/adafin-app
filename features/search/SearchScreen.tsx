import { useQueryClient } from "@tanstack/react-query";
import { type Href, useLocalSearchParams, useNavigation } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import {
  MY_REQUESTS_PREVIEW,
  SEARCH_DEBOUNCE_MS,
  SEARCH_SECTION_SHOWN,
} from "@/constants/Search";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { SearchField } from "@/design/components/SearchField";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TabHeader } from "@/design/components/TabHeader";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { aspect, layout } from "@/design/space";
import { HomeRowSkeleton } from "@/features/home/HomeRow";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { ManhwaRequestRow } from "@/features/manhwa/requests/ManhwaRequestRow";
import {
  type ManhwaRequestTarget,
  useManhwaRequestSheet,
} from "@/features/manhwa/requests/ManhwaRequestSheet";
import {
  ManhwaAddSection,
  ManhwaGenreShelf,
  ManhwaStartSections,
} from "@/features/manhwa/requests/ManhwaSearchSections";
import { useManhwaRequests } from "@/features/manhwa/requests/queries";
import {
  manhwaLimiter,
  manhwaTabVisibleAtom,
} from "@/features/manhwa/session/state";
import { networks, studios } from "@/features/seerr/data";
import { canRequest, canRequestAny } from "@/features/seerr/requests";
import { MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import {
  StatusBackdrop,
  TabRootHeader,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { PullRefreshControl } from "@/modules/pull-refresh";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { serverKey } from "@/utils/capabilities/parse";
import { eventBus } from "@/utils/eventBus";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { spoken } from "@/utils/media/format";
import { fromManhwaSeries } from "@/utils/media/fromManhwa";
import { fromSeerr, seerrKey } from "@/utils/media/fromSeerr";
import { companyTiles, GenreShelf, GenreShelfSkeleton } from "./GenreShelf";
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
import { OfflineSearch } from "./OfflineSearch";
import { RequestRow } from "./RequestRow";
import {
  RESULT_ROW_IMAGE_WIDTH,
  ResultRow,
  ResultSeparator,
} from "./ResultRow";
import {
  addRecent,
  recentSearchesAtom,
  removeRecent,
  updateRecentAtom,
} from "./recent";
import { titleRequestState } from "./requestStatus";
import {
  DISCOVER_TITLES,
  jellyfinRows,
  moreKind,
  targetOf,
  watchDetail,
} from "./resultRows";
import {
  SEARCH_REQUESTS_HREF,
  searchDiscoverHref,
  searchManhwaSeriesHref,
} from "./routes";
import {
  DiscoverShelf,
  RecentRow,
  readDetail,
  Section,
  SkeletonRows,
} from "./SearchSections";
import { SharpTop } from "./SharpTop";
import { RequestSlot, StatusPill } from "./StatusPill";
import { USES_SYSTEM_SEARCH_FIELD } from "./systemSearchField";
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

/** The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over the page. */
const BOTTOM_CLEARANCE =
  Platform.OS === "ios" ? 110 : FLOATING_BAR_CLEARANCE + 8;
const ROW_IMAGE_REQUEST = RESULT_ROW_IMAGE_WIDTH * 2;

const SCOPE_LABEL: Record<SearchScope, string> = {
  all: "adafin.search.scope_all",
  movies: "adafin.search.scope_movies",
  shows: "adafin.search.scope_shows",
  manhwa: "adafin.search.scope_manhwa",
};

const GENRE_SHELF_TITLE: Record<GenreMedia, string> = {
  [MediaType.MOVIE]: "adafin.search.movie_genres",
  [MediaType.TV]: "adafin.search.show_genres",
};

/** The system search field's handle (iOS 26's Search, and TV's search page). */
export type HeaderSearchBar = {
  focus: () => void;
  blur: () => void;
  setText: (text: string) => void;
  clearText: () => void;
};

export function SearchScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { scrollY, onScroll } = useTabRootScroll();
  const params = useLocalSearchParams<{ q?: string }>();
  const queryClient = useQueryClient();
  const selectHaptic = useTideHaptic("select");

  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const manhwaVisible = useAtomValue(manhwaTabVisibleAtom);
  const { session } = useManhwaContext();
  // Resolved as the request queries resolve it: the server's flag, this build
  // and the server's own origin.
  const manhwaRequests = useManhwaRequests();
  const { seerrApi, seerrUser } = useSeerr();
  const permissions = seerrUser?.permissions ?? 0;
  const { isConnected, serverConnected } = useNetworkStatus();
  const online = isConnected && serverConnected !== false;

  const sections = searchSections({
    seerr: Boolean(seerrApi),
    manhwa: manhwaVisible,
    manhwaRequests: Boolean(manhwaRequests.base),
    online,
  });

  const [text, setText] = useState(params.q ?? "");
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

  // iOS 26: the system field, which sits in the tab bar; elsewhere the page's
  // own field under the tab header (`systemSearchField.ts`).
  const searchBar = useRef<HeaderSearchBar>(null);
  const field = useRef<TextInputInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  const placeholder = manhwaVisible
    ? t("adafin.search.placeholder_all")
    : t("adafin.search.placeholder");
  useLayoutEffect(() => {
    if (!USES_SYSTEM_SEARCH_FIELD) return;
    navigation.setOptions({
      headerSearchBarOptions: {
        ref: searchBar,
        placeholder,
        autoCapitalize: "none",
        hideWhenScrolling: false,
        autoFocus: false,
        onChangeText: (event: { nativeEvent: { text: string } }) =>
          setText(event.nativeEvent.text),
        onSearchButtonPress: (event: { nativeEvent: { text: string } }) =>
          rememberRef.current(event.nativeEvent.text),
        onCancelButtonPress: () => setText(""),
        textColor: tide.text,
        hintTextColor: tide.text3,
        headerIconColor: tide.text2,
        tintColor: tide.accentText,
      },
    });
  }, [navigation, placeholder]);

  const fillField = (value: string) => {
    setText(value);
    searchBar.current?.setText(value);
  };

  // A search handed in (a link) fills the field.
  useEffect(() => {
    if (!params.q) return;
    setText(params.q);
    searchBar.current?.setText(params.q);
  }, [params.q]);

  // A second tap on the Search tab focuses the field. Coming from another tab
  // does not: the keyboard would cover Discover and Your requests.
  useEffect(
    () =>
      eventBus.on("searchTabPressed", () => {
        if (!navigation.isFocused()) return;
        if (USES_SYSTEM_SEARCH_FIELD) {
          searchBar.current?.focus();
          return;
        }
        scroller.current?.scrollTo({ y: 0, animated: true });
        field.current?.focus();
      }),
    [navigation],
  );

  const top = (
    <>
      {USES_SYSTEM_SEARCH_FIELD ? (
        // The account button is in the navigation bar, on this row.
        <TabHeader title={t("tabs.search")} />
      ) : (
        <TabRootHeader title={t("tabs.search")} />
      )}
      {USES_SYSTEM_SEARCH_FIELD ? null : (
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          onSubmit={remember}
          inputRef={field}
          style={styles.field}
          testID='search-field'
        />
      )}
    </>
  );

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
  const studioTiles = useMemo(
    () => companyTiles(studios, seerrApi),
    [seerrApi],
  );
  const networkTiles = useMemo(
    () => companyTiles(networks, seerrApi),
    [seerrApi],
  );
  const openStudio = (key: string) => {
    const studio = studios.find(({ id }) => String(id) === key);
    if (studio) router.push(searchCompanyHref(MediaType.MOVIE, studio));
  };
  const openNetwork = (key: string) => {
    const network = networks.find(({ id }) => String(id) === key);
    if (network) router.push(searchCompanyHref(MediaType.TV, network));
  };
  const { open: openSheet, sheet } = useRequestSheet();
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
  const shown = <T,>(key: string, items: T[]) =>
    expanded[key] ? items : items.slice(0, SEARCH_SECTION_SHOWN);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0] === "search" ||
          (q.queryKey[0] === "adafin-manhwa" && q.queryKey[3] === "requests") ||
          (q.queryKey[0] === "seerr" &&
            (q.queryKey[1] === "discover" || q.queryKey[1] === "requests")),
      });
    } finally {
      setRefreshing(false);
    }
  };

  const open = (href: Href) => {
    if (query) remember(query);
    router.push(href);
  };
  const openSeerr = (title: SeerrTitle) => {
    if (query) remember(query);
    openSheet(targetOf(title));
  };
  const openManhwa = (target: ManhwaRequestTarget) => {
    if (query) remember(query);
    manhwaSheet.open(target);
  };

  if (!sections.downloadsOnly && !api) return null;

  // Offline swaps only the body: the field stays mounted, keyboard and all.
  const offline = sections.downloadsOnly;

  const cardOptions = { api, t, posterWidth: ROW_IMAGE_REQUEST };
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
  const genreShelves = genreRows.filter((row) => seerrInScope(row.media, show));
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
  const settled = !waiting && !watch.fetching;
  const addManhwa = sections.addManhwa && show.read;
  const mayRequest = canRequestAny(permissions);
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

  return (
    <View style={styles.screen}>
      <SharpTop>
        <Animated.ScrollView
          ref={scroller as never}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={styles.screen}
          keyboardDismissMode='on-drag'
          keyboardShouldPersistTaps='handled'
          contentInsetAdjustmentBehavior='never'
          contentContainerStyle={[
            { paddingBottom: insets.bottom + BOTTOM_CLEARANCE },
            (offline || (startEmpty && !query)) && styles.grow,
          ]}
          refreshControl={
            offline ? undefined : (
              <PullRefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={tide.text2}
                progressViewOffset={insets.top}
              />
            )
          }
        >
          {top}
          {offline ? (
            <OfflineSearch
              query={query}
              recent={recent}
              onRecent={fillField}
              onOpen={(href) => open(href)}
            />
          ) : (
            <>
              {sections.scopes.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  // A horizontal ScrollView grows by default: on the start page it took half the height.
                  style={styles.chipRow}
                  contentContainerStyle={styles.chips}
                  keyboardShouldPersistTaps='handled'
                >
                  {sections.scopes.map((value) => (
                    <Chip
                      key={value}
                      label={t(SCOPE_LABEL[value])}
                      selected={effectiveScope === value}
                      onPress={() => {
                        if (value !== scope) selectHaptic();
                        setScope(value);
                      }}
                    />
                  ))}
                </ScrollView>
              ) : null}

              {query === "" ? (
                <>
                  {recent.length > 0 ? (
                    <View>
                      <SectionHeader
                        title={t("adafin.search.recent")}
                        first
                        onSeeAll={() =>
                          updateRecent({ owner, change: () => [] })
                        }
                        actionLabel={t("adafin.search.clear")}
                        actionIcon={null}
                      />
                      {recent.map((entry, index) => (
                        <View key={entry}>
                          {index > 0 ? (
                            <View style={styles.recentLine} />
                          ) : null}
                          <RecentRow
                            text={entry}
                            onPress={() => fillField(entry)}
                            onRemove={() =>
                              updateRecent({
                                owner,
                                change: (list) => removeRecent(list, entry),
                              })
                            }
                          />
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {requestRows.length > 0 ? (
                    <View>
                      <SectionHeader
                        title={t("adafin.search.your_requests")}
                        first={recent.length === 0}
                        onSeeAll={() => router.push(SEARCH_REQUESTS_HREF)}
                      />
                      {requestRows.map((entry, index) => (
                        <View key={entry.key}>
                          {index > 0 ? <ResultSeparator /> : null}
                          {entry.kind === "seerr" ? (
                            <RequestRow
                              request={entry.request}
                              onOpen={openSheet}
                            />
                          ) : (
                            <ManhwaRequestRow
                              request={entry.request}
                              onOpen={openManhwa}
                              onOpenSeries={(seriesId) =>
                                open(searchManhwaSeriesHref(seriesId))
                              }
                            />
                          )}
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {/* On the Manhwa scope its shelves stand alone. */}
                  {addManhwa &&
                  (effectiveScope === "manhwa" || !sections.discover) ? (
                    <ManhwaStartSections
                      first={recent.length === 0 && requestRows.length === 0}
                      onOpen={openManhwa}
                    />
                  ) : null}

                  {sections.discover
                    ? discoverRows.map((row, index) => (
                        <Fragment key={row.key}>
                          {row.loading ? (
                            <HomeRowSkeleton shape='poster' />
                          ) : (
                            <DiscoverShelf
                              title={DISCOVER_TITLES[row.key](t)}
                              titles={row.titles}
                              mixed={!row.media && !onlyMedia}
                              first={
                                index === 0 &&
                                recent.length === 0 &&
                                requestRows.length === 0
                              }
                              onOpen={openSeerr}
                              onSeeAll={() =>
                                router.push(
                                  searchDiscoverHref(row.key, onlyMedia),
                                )
                              }
                            />
                          )}
                          {/* Genres right under the first row, as Seerr's own Discover. */}
                          {index === 0
                            ? genreShelves.map((genres) =>
                                genres.loading ? (
                                  <GenreShelfSkeleton key={genres.media} />
                                ) : (
                                  <GenreShelf
                                    key={genres.media}
                                    title={t(GENRE_SHELF_TITLE[genres.media])}
                                    tiles={genres.genres.map((genre) => ({
                                      key: String(genre.id),
                                      name: genre.name,
                                      image: {
                                        uri: seerrApi?.imageProxy(
                                          genre.backdrops?.[0],
                                          genreTileImageSize(genre.id),
                                        ),
                                      },
                                    }))}
                                    onOpen={(key) => {
                                      const genre = genres.genres.find(
                                        ({ id }) => String(id) === key,
                                      );
                                      if (genre)
                                        router.push(
                                          searchGenreHref(genres.media, genre),
                                        );
                                    }}
                                  />
                                ),
                              )
                            : null}
                          {index === 0 && addManhwa ? (
                            <ManhwaGenreShelf />
                          ) : null}
                          {/* Studios under popular films, networks under popular shows. */}
                          {row.key === "popular_movies" ? (
                            <GenreShelf
                              title={t("adafin.search.studios")}
                              tiles={studioTiles}
                              onOpen={openStudio}
                            />
                          ) : null}
                          {row.key === "popular_tv" ? (
                            <GenreShelf
                              title={t("adafin.search.networks")}
                              tiles={networkTiles}
                              onOpen={openNetwork}
                            />
                          ) : null}
                        </Fragment>
                      ))
                    : null}

                  {startEmpty ? (
                    <View style={styles.centre}>
                      <EmptyState
                        title={t("adafin.search.start_title")}
                        message={
                          manhwaVisible
                            ? t("adafin.search.start_message_all")
                            : t("adafin.search.start_message")
                        }
                      />
                    </View>
                  ) : null}
                </>
              ) : (
                <>
                  {watch.failed ? (
                    <View style={styles.failed}>
                      <TideText variant='secondary' color='text2'>
                        {t("adafin.search.failed")}
                      </TideText>
                      <Button
                        variant='secondary'
                        label={t("adafin.search.retry")}
                        onPress={() => watch.refetch()}
                      />
                    </View>
                  ) : null}

                  {libraryCount === 0 && waiting ? <SkeletonRows /> : null}

                  {watchRows.length > 0 ? (
                    <Section
                      title={t("adafin.shell.watch")}
                      count={watchRows.length}
                      first
                      expanded={expanded.watch}
                      onExpand={() =>
                        setExpanded((e) => ({ ...e, watch: true }))
                      }
                    >
                      {shown("watch", watchRows).map(({ item, card }) => (
                        <ResultRow
                          key={card.id}
                          title={card.title}
                          detail={watchDetail(t, item, card)}
                          icon={card.mediaKind}
                          image={card.poster}
                          onPress={() => card.route && open(card.route)}
                          accessibilityLabel={card.accessibilityLabel}
                          testID='search-watch-result'
                        />
                      ))}
                    </Section>
                  ) : null}

                  {readRows.length > 0 ? (
                    <Section
                      title={t("adafin.shell.read")}
                      count={readRows.length}
                      first={watchRows.length === 0}
                      expanded={expanded.read}
                      onExpand={() =>
                        setExpanded((e) => ({ ...e, read: true }))
                      }
                    >
                      {shown("read", readRows).map(({ series, card }) => (
                        <ResultRow
                          key={card.id}
                          title={card.title}
                          detail={readDetail(t, series, card)}
                          icon='manhwa'
                          image={card.poster}
                          onPress={() =>
                            open(searchManhwaSeriesHref(series.id))
                          }
                          accessibilityLabel={card.accessibilityLabel}
                        />
                      ))}
                    </Section>
                  ) : null}

                  {episodeRows.length > 0 ? (
                    <Section
                      title={t("adafin.search.episodes")}
                      count={episodeRows.length}
                      expanded={expanded.episodes}
                      onExpand={() =>
                        setExpanded((e) => ({ ...e, episodes: true }))
                      }
                    >
                      {shown("episodes", episodeRows).map(({ item, card }) => (
                        <ResultRow
                          key={card.id}
                          title={item.Name ?? card.title}
                          detail={[card.title, card.progress?.where]
                            .filter(Boolean)
                            .join(" · ")}
                          icon='show'
                          image={card.poster}
                          onPress={() => card.route && open(card.route)}
                          accessibilityLabel={card.accessibilityLabel}
                        />
                      ))}
                    </Section>
                  ) : null}

                  {moreRows.length > 0 ? (
                    <Section
                      title={t("adafin.search.more_in_library")}
                      count={moreRows.length}
                      expanded={expanded.more}
                      onExpand={() =>
                        setExpanded((e) => ({ ...e, more: true }))
                      }
                    >
                      {shown("more", moreRows).map((item) => {
                        const kind = moreKind(t, item);
                        return (
                          <ResultRow
                            key={item.Id}
                            title={item.Name ?? ""}
                            detail={kind.label}
                            icon={kind.icon}
                            round={kind.round}
                            image={{
                              uri:
                                getItemImageUrl(api, item, "primary", {
                                  width: ROW_IMAGE_REQUEST,
                                }) ?? undefined,
                              aspect: kind.round ? 1 : aspect.poster,
                              fit: "fill",
                            }}
                            onPress={() =>
                              open(getItemNavigation(item, "(search)") as Href)
                            }
                            accessibilityLabel={spoken(
                              item.Name ?? "",
                              kind.label,
                            )}
                          />
                        );
                      })}
                    </Section>
                  ) : null}

                  {addRows.length > 0 ? (
                    <View>
                      <SectionHeader
                        title={t("adafin.search.not_in_library")}
                        caption={
                          mayRequest
                            ? t("adafin.search.add_caption")
                            : undefined
                        }
                        first={libraryCount === 0}
                      />
                      {addRows.map((title, index) => {
                        const state = titleRequestState(title.mediaInfo);
                        const card = fromSeerr(title, { t, api: seerrApi });
                        // The row still opens the title; it just doesn't offer
                        // what the server would refuse.
                        const plain =
                          state === "none" && !canRequest(title, permissions);
                        return (
                          <View key={seerrKey(title)}>
                            {index > 0 ? <ResultSeparator /> : null}
                            <ResultRow
                              title={card.title}
                              detail={card.subtitle}
                              icon={card.mediaKind}
                              image={card.poster}
                              onPress={() => openSeerr(title)}
                              trailing={
                                plain ? undefined : (
                                  <RequestSlot requested={state !== "none"}>
                                    {state === "none" ? (
                                      <Button
                                        variant='soft'
                                        icon='add'
                                        label={t("adafin.search.request")}
                                        onPress={() => openSeerr(title)}
                                        accessibilityLabel={t(
                                          "adafin.search.request_title",
                                          { title: card.title },
                                        )}
                                      />
                                    ) : (
                                      <StatusPill state={state} />
                                    )}
                                  </RequestSlot>
                                )
                              }
                              accessibilityLabel={spoken(
                                card.accessibilityLabel,
                                t(`adafin.search.status.${state}`),
                              )}
                            />
                          </View>
                        );
                      })}
                      {mayRequest ? (
                        <TideText
                          variant='caption'
                          color='text3'
                          style={styles.footnote}
                        >
                          {t("adafin.search.add_footnote")}
                        </TideText>
                      ) : null}
                    </View>
                  ) : null}

                  {addManhwa ? (
                    <ManhwaAddSection
                      query={query}
                      first={libraryCount === 0 && addRows.length === 0}
                      onOpen={openManhwa}
                    />
                  ) : null}

                  {settled && nothing && !watch.failed ? (
                    <EmptyState
                      title={t("adafin.search.no_results", { query })}
                      message={
                        sections.addTitles
                          ? t("adafin.search.no_results_anywhere")
                          : t("adafin.search.no_results_message")
                      }
                    />
                  ) : null}
                </>
              )}
            </>
          )}
        </Animated.ScrollView>
      </SharpTop>
      <StatusBackdrop scrollY={scrollY} />
      {sheet}
      {manhwaSheet.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  field: { marginTop: 4, marginBottom: 4 },
  grow: { flexGrow: 1 },
  // Only the start page's message centres; the header and field stay on top.
  centre: { flex: 1, justifyContent: "center" },
  chipRow: { flexGrow: 0 },
  chips: {
    flexDirection: "row",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  failed: {
    alignItems: "center",
    gap: 12,
    paddingTop: 24,
    paddingHorizontal: layout.screenMargin,
  },
  footnote: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  recentLine: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tide.line,
    marginLeft: layout.screenMargin + 27,
  },
});
