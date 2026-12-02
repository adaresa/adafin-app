import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { type Href, useLocalSearchParams, useNavigation } from "expo-router";
import type { TFunction } from "i18next";
import { useAtomValue, useSetAtom } from "jotai";
import {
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
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { currentCapabilitiesAtom } from "@/adafin/capabilities/atoms";
import { serverKey } from "@/adafin/capabilities/parse";
import {
  MY_REQUESTS_PREVIEW,
  SEARCH_DEBOUNCE_MS,
  SEARCH_SECTION_SHOWN,
} from "@/adafin/constants";
import { tide } from "@/adafin/design/colors";
import { Button } from "@/adafin/design/components/Button";
import { Chip } from "@/adafin/design/components/Chip";
import { EmptyState } from "@/adafin/design/components/EmptyState";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { useTideHaptic } from "@/adafin/design/haptics";
import { aspect, layout, radii } from "@/adafin/design/space";
import { HomeRow, HomeRowSkeleton } from "@/adafin/home/HomeRow";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { useManhwaContext } from "@/adafin/manhwa/library/queries";
import {
  manhwaLimiter,
  manhwaTabVisibleAtom,
} from "@/adafin/manhwa/session/state";
import type { CardModel } from "@/adafin/media/cardModel";
import { mediaLabel, spoken } from "@/adafin/media/format";
import { fromJellyfin } from "@/adafin/media/fromJellyfin";
import { fromManhwaSeries } from "@/adafin/media/fromManhwa";
import { fromSeerr, seerrKey, seerrYear } from "@/adafin/media/fromSeerr";
import { AccountButton } from "@/adafin/shell/AccountButton";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useSeerr } from "@/hooks/useSeerr";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { eventBus } from "@/utils/eventBus";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { MediaRequest } from "@/utils/seerr/types";
import { manhwaRequestsOn, searchSections } from "./gating";
import {
  type SearchScope,
  type SeerrTitle,
  scopeShows,
  seerrTitleName,
} from "./model";
import { OfflineSearch } from "./OfflineSearch";
import { RequestRow } from "./RequestRow";
import type { RequestTarget } from "./RequestSheet";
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
import { SEARCH_REQUESTS_HREF, searchManhwaSeriesHref } from "./routes";
import { StatusPill } from "./StatusPill";
import { useRequestSheet } from "./useRequestSheet";
import {
  type DiscoverRowKey,
  useAddSearch,
  useDebouncedValue,
  useDiscover,
  useMoreSearch,
  useMyRequests,
  useReadSearch,
  useWatchSearch,
} from "./useSearchData";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 110 : 32;
/** The width the row's poster is asked for: twice the row's 46 pt. */
const ROW_IMAGE_REQUEST = RESULT_ROW_IMAGE_WIDTH * 2;
/** Grey rows drawn while the first answer is on its way. */
const SKELETON_ROWS = 4;

type HeaderSearchBar = {
  focus: () => void;
  blur: () => void;
  setText: (text: string) => void;
  clearText: () => void;
};

/** A Seerr title as the sheet's first draw: what the result already holds. */
const targetOf = (title: SeerrTitle): RequestTarget => ({
  mediaType: title.mediaType!,
  id: title.id,
  title: seerrTitleName(title),
  posterPath: title.posterPath,
  year: seerrYear(title),
  overview: title.overview,
});

/** A library title's second line: kind, year and what's left. */
const watchDetail = (
  t: TFunction,
  item: BaseItemDto,
  card: CardModel,
): string =>
  item.Type === "Episode"
    ? (card.subtitle ?? card.mediaLabel)
    : [
        card.mediaLabel,
        item.ProductionYear ? String(item.ProductionYear) : undefined,
        card.progress?.left,
      ]
        .filter(Boolean)
        .join(" · ") || mediaLabel(t, card.mediaKind);

/** A person's, a collection's or music's kind, in words and as a glyph. */
const moreKind = (
  t: TFunction,
  item: BaseItemDto,
): { label: string; icon: TideIconName; round: boolean } => {
  switch (item.Type) {
    case "Person":
      return {
        label: t("adafin.search.kind_person"),
        icon: "person",
        round: true,
      };
    case "BoxSet":
      return {
        label: t("adafin.search.kind_collection"),
        icon: "collections",
        round: false,
      };
    case "MusicArtist":
      return {
        label: t("adafin.search.kind_artist"),
        icon: "music",
        round: true,
      };
    case "MusicAlbum":
      return {
        label: t("adafin.search.kind_album"),
        icon: "music",
        round: false,
      };
    case "Playlist":
      return {
        label: t("adafin.search.kind_playlist"),
        icon: "music",
        round: false,
      };
    default:
      return {
        label: t("adafin.search.kind_song"),
        icon: "music",
        round: false,
      };
  }
};

const DISCOVER_TITLES: Record<DiscoverRowKey, (t: TFunction) => string> = {
  trending: (t) => t("search.trending"),
  popular_movies: (t) => t("search.popular_movies"),
  popular_tv: (t) => t("search.popular_tv"),
  upcoming_movies: (t) => t("search.upcoming_movies"),
  upcoming_tv: (t) => t("search.upcoming_tv"),
};

/**
 * Search & Add (design brief §2, mockup A; M13). One field; results in two
 * sections, Watch (the library's films, shows and episodes) and Read (the
 * bridge's manhwa), on the shared card model, each opening the M11 detail
 * page. With nothing typed: recent searches, Your requests and Discover
 * (Seerr's trending, popular and upcoming). A search the library cannot
 * answer offers Seerr's results to request. Every source is asked in
 * parallel and only when the server offers it: a plain Jellyfin gets Watch's
 * results and nothing else. Offline, only downloads are searched.
 */
export function SearchScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ q?: string; scope?: string }>();
  const queryClient = useQueryClient();
  const selectHaptic = useTideHaptic("select");

  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const capabilities = useAtomValue(currentCapabilitiesAtom);
  const manhwaVisible = useAtomValue(manhwaTabVisibleAtom);
  const { session } = useManhwaContext();
  const { seerrApi } = useSeerr();
  const { isConnected, serverConnected } = useNetworkStatus();
  const online = isConnected && serverConnected !== false;

  const sections = searchSections({
    seerr: Boolean(seerrApi),
    manhwa: manhwaVisible,
    manhwaRequests: manhwaRequestsOn(capabilities),
    online,
  });

  const [text, setText] = useState(params.q ?? "");
  const [scope, setScope] = useState<SearchScope>(
    params.scope === "read" ? "read" : "all",
  );
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  // Clearing the field shows the start page at once, not after the pause.
  const query = text.trim() === "" ? "" : debounced;
  const effectiveScope = sections.scopes ? scope : "all";
  const show = scopeShows(effectiveScope);

  // Recent searches, per server and user.
  const owner = `${api?.basePath ? serverKey(api.basePath) : ""}|${user?.Id ?? ""}`;
  const recent = useAtomValue(recentSearchesAtom)[owner] ?? [];
  const updateRecent = useSetAtom(updateRecentAtom);
  const remember = useCallback(
    (value: string) =>
      updateRecent({ owner, change: (list) => addRecent(list, value) }),
    [owner, updateRecent],
  );
  const rememberRef = useRef(remember);
  rememberRef.current = remember;

  // The header's search field: the system's own (upstream's), so iOS 26's
  // search tab and its keyboard behave as everywhere else.
  const searchBar = useRef<HeaderSearchBar>(null);
  const placeholder = manhwaVisible
    ? t("adafin.search.placeholder_all")
    : t("adafin.search.placeholder");
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <AccountButton />,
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

  // A search handed in (a link, Read's +) fills the field once.
  useEffect(() => {
    if (params.q) searchBar.current?.setText(params.q);
  }, [params.q]);
  useEffect(() => {
    if (params.scope === "read") setScope("read");
  }, [params.scope]);

  // Tapping the Search tab again, while on it, puts the cursor in the
  // field. Coming from another tab does not: the keyboard would cover
  // Discover and Your requests every time (upstream focused on both).
  useEffect(
    () =>
      eventBus.on("searchTabPressed", () => {
        if (navigation.isFocused()) searchBar.current?.focus();
      }),
    [navigation],
  );

  const fillField = (value: string) => {
    setText(value);
    searchBar.current?.setText(value);
  };

  // --- data, every source at once
  const watch = useWatchSearch(query, sections.watch && show.watch);
  const more = useMoreSearch(query, sections.watch && show.watch);
  const read = useReadSearch(query, sections.read && show.read);
  const libraryIds = useMemo(
    () => new Set(watch.titles.map((item) => item.Id ?? "")),
    [watch.titles],
  );
  const add = useAddSearch(query, sections.addTitles && show.watch, libraryIds);
  const discover = useDiscover(sections.discover && query === "");
  const requests = useMyRequests(sections.yourRequests);
  const { open: openSheet, sheet } = useRequestSheet();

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

  if (!sections.downloadsOnly && !api) return null;

  if (sections.downloadsOnly) {
    return (
      <OfflineSearch
        query={query}
        recent={recent}
        onRecent={fillField}
        onOpen={(href) => open(href)}
      />
    );
  }

  // --- results
  const watchRows = show.watch
    ? watch.titles
        .map((item) => ({
          item,
          card: fromJellyfin(item, { api, t, posterWidth: ROW_IMAGE_REQUEST }),
        }))
        .filter((row): row is { item: BaseItemDto; card: CardModel } =>
          Boolean(row.card),
        )
    : [];
  const episodeRows = show.watch
    ? watch.episodes
        .map((item) => ({
          item,
          card: fromJellyfin(item, { api, t, posterWidth: ROW_IMAGE_REQUEST }),
        }))
        .filter((row): row is { item: BaseItemDto; card: CardModel } =>
          Boolean(row.card),
        )
    : [];
  const readRows = show.read
    ? read.series.map((series) => ({
        series,
        card: fromManhwaSeries(series, manhwaOptions),
      }))
    : [];
  const moreRows = show.watch ? more.items : [];
  const addRows = show.watch ? add.titles : [];

  const libraryCount =
    watchRows.length + episodeRows.length + readRows.length + moreRows.length;
  const waiting =
    (show.watch && (watch.loading || add.loading)) ||
    (show.read && read.loading);
  const settled = !waiting && !watch.fetching;
  const nothing = libraryCount === 0 && addRows.length === 0;

  const requestRows = (requests.data?.pages[0]?.results ??
    []) as MediaRequest[];
  const startEmpty =
    recent.length === 0 &&
    !sections.discover &&
    (!sections.yourRequests || requestRows.length === 0);

  return (
    <>
      <ScrollView
        style={styles.screen}
        keyboardDismissMode='on-drag'
        keyboardShouldPersistTaps='handled'
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={[
          styles.content,
          startEmpty && !query && styles.grow,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={tide.text2}
          />
        }
      >
        {sections.scopes ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps='handled'
          >
            {(["all", "watch", "read"] as const).map((value) => (
              <Chip
                key={value}
                label={
                  value === "all"
                    ? t("adafin.search.scope_all")
                    : value === "watch"
                      ? t("adafin.shell.watch")
                      : t("adafin.shell.read")
                }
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
                  onSeeAll={() => updateRecent({ owner, change: () => [] })}
                  actionLabel={t("adafin.search.clear")}
                  actionIcon={null}
                />
                {recent.map((entry, index) => (
                  <View key={entry}>
                    {index > 0 ? <View style={styles.recentLine} /> : null}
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

            {sections.yourRequests && requestRows.length > 0 ? (
              <View>
                <SectionHeader
                  title={t("adafin.search.your_requests")}
                  first={recent.length === 0}
                  onSeeAll={() => router.push(SEARCH_REQUESTS_HREF)}
                />
                {requestRows
                  .slice(0, MY_REQUESTS_PREVIEW)
                  .map((request, index) => (
                    <View key={request.id}>
                      {index > 0 ? <ResultSeparator /> : null}
                      <RequestRow request={request} onOpen={openSheet} />
                    </View>
                  ))}
              </View>
            ) : null}

            {sections.discover
              ? discover.map((row, index) =>
                  row.loading ? (
                    <HomeRowSkeleton key={row.key} shape='poster' />
                  ) : (
                    <DiscoverShelf
                      key={row.key}
                      title={DISCOVER_TITLES[row.key](t)}
                      titles={row.titles}
                      first={
                        index === 0 &&
                        recent.length === 0 &&
                        requestRows.length === 0
                      }
                      onOpen={openSeerr}
                    />
                  ),
                )
              : null}

            {startEmpty ? (
              <EmptyState
                title={t("adafin.search.start_title")}
                message={
                  manhwaVisible
                    ? t("adafin.search.start_message_all")
                    : t("adafin.search.start_message")
                }
              />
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
                onExpand={() => setExpanded((e) => ({ ...e, watch: true }))}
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
                onExpand={() => setExpanded((e) => ({ ...e, read: true }))}
              >
                {shown("read", readRows).map(({ series, card }) => (
                  <ResultRow
                    key={card.id}
                    title={card.title}
                    detail={readDetail(t, series, card)}
                    icon='manhwa'
                    image={card.poster}
                    onPress={() => open(searchManhwaSeriesHref(series.id))}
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
                onExpand={() => setExpanded((e) => ({ ...e, episodes: true }))}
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
                onExpand={() => setExpanded((e) => ({ ...e, more: true }))}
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
                      accessibilityLabel={spoken(item.Name ?? "", kind.label)}
                    />
                  );
                })}
              </Section>
            ) : null}

            {addRows.length > 0 ? (
              <View>
                <SectionHeader
                  title={t("adafin.search.not_in_library")}
                  caption={t("adafin.search.add_caption")}
                  first={libraryCount === 0}
                />
                {addRows.map((title, index) => {
                  const state = titleRequestState(title.mediaInfo);
                  const card = fromSeerr(title, { t, api: seerrApi });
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
                          state === "none" ? (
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
                <TideText
                  variant='caption'
                  color='text3'
                  style={styles.footnote}
                >
                  {t("adafin.search.add_footnote")}
                </TideText>
              </View>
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
      </ScrollView>
      {sheet}
    </>
  );
}

/** A manhwa series' second line: new chapters, where you are, or its size. */
const readDetail = (
  t: TFunction,
  series: LibrarySeries,
  card: CardModel,
): string =>
  card.subtitle ??
  [
    card.mediaLabel,
    series.chapters > 0
      ? t("adafin.search.chapter_count", { count: series.chapters })
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

/** A results section: a header with its count, rows, and "Show all". */
function Section({
  title,
  count,
  first,
  expanded,
  onExpand,
  children,
}: {
  title: string;
  count: number;
  first?: boolean;
  expanded?: boolean;
  onExpand: () => void;
  children: React.ReactNode[];
}) {
  const { t } = useTranslation();
  return (
    <View>
      <SectionHeader title={title} count={String(count)} first={first} />
      {children.map((child, index) => (
        <View key={index}>
          {index > 0 ? <ResultSeparator /> : null}
          {child}
        </View>
      ))}
      {!expanded && count > SEARCH_SECTION_SHOWN ? (
        <Pressable
          onPress={onExpand}
          style={({ pressed }) => [styles.showAll, pressed && styles.pressed]}
          accessibilityRole='button'
        >
          <TideText variant='secondary' color='accentText'>
            {t("adafin.search.show_all", { count })}
          </TideText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One of Discover's rows: Seerr's posters, each opening the request sheet. */
function DiscoverShelf({
  title,
  titles,
  first,
  onOpen,
}: {
  title: string;
  titles: SeerrTitle[];
  first: boolean;
  onOpen: (title: SeerrTitle) => void;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const { cards, byKey } = useMemo(() => {
    const map = new Map<string, SeerrTitle>();
    const list = titles.map((entry) => {
      map.set(seerrKey(entry), entry);
      const state = titleRequestState(entry.mediaInfo);
      return fromSeerr(entry, {
        t,
        api: seerrApi,
        subtitle:
          state === "none" ? undefined : t(`adafin.search.status.${state}`),
      });
    });
    return { cards: list, byKey: map };
  }, [titles, t, seerrApi]);
  return (
    <HomeRow
      title={title}
      cards={cards}
      shape='poster'
      first={first}
      onPress={(card) => {
        const entry = byKey.get(card.id);
        if (entry) onOpen(entry);
      }}
    />
  );
}

function RecentRow({
  text,
  onPress,
  onRemove,
}: {
  text: string;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.recent}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.recentMain, pressed && styles.pressed]}
        accessibilityRole='button'
        accessibilityHint={t("adafin.search.recent_hint")}
      >
        <TideIcon name='search' size={15} color={tide.text3} />
        <TideText variant='body' numberOfLines={1} style={styles.recentText}>
          {text}
        </TideText>
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={10}
        style={styles.recentRemove}
        accessibilityRole='button'
        accessibilityLabel={t("adafin.search.remove_recent", { query: text })}
      >
        <TideIcon name='close' size={13} color={tide.text3} />
      </Pressable>
    </View>
  );
}

function SkeletonRows() {
  return (
    <View
      style={styles.skeleton}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <View style={styles.skeletonImage} />
          <View style={styles.skeletonText}>
            <View style={[styles.skeletonLine, { width: "62%" }]} />
            <View style={[styles.skeletonLine, { width: "38%" }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  content: { paddingBottom: BOTTOM_CLEARANCE },
  grow: { flexGrow: 1, justifyContent: "center" },
  chips: {
    flexDirection: "row",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  pressed: { opacity: 0.6 },
  failed: {
    alignItems: "center",
    gap: 12,
    paddingTop: 24,
    paddingHorizontal: layout.screenMargin,
  },
  showAll: {
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 12,
  },
  footnote: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  recent: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: layout.screenMargin,
  },
  recentMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingVertical: 12,
  },
  recentText: { flex: 1 },
  recentRemove: { padding: 6 },
  recentLine: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tide.line,
    marginLeft: layout.screenMargin + 27,
  },
  skeleton: { paddingTop: 20 },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  skeletonImage: {
    width: RESULT_ROW_IMAGE_WIDTH,
    height: RESULT_ROW_IMAGE_WIDTH / aspect.poster,
    borderRadius: radii.imageSmall,
    backgroundColor: tide.surface,
  },
  skeletonText: { flex: 1, gap: 8 },
  skeletonLine: { height: 10, borderRadius: 4, backgroundColor: tide.surface },
});
