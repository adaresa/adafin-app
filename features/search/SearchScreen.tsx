import { useQueryClient } from "@tanstack/react-query";
import { type Href, useLocalSearchParams, useNavigation } from "expo-router";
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
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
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
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { aspect, layout } from "@/design/space";
import { HomeRowSkeleton } from "@/features/home/HomeRow";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import {
  type ManhwaRequestTarget,
  useManhwaRequestSheet,
} from "@/features/manhwa/requests/ManhwaRequestSheet";
import {
  ManhwaAddSection,
  ManhwaBrowseShelves,
  ManhwaRequestsSection,
} from "@/features/manhwa/requests/ManhwaSearchSections";
import {
  manhwaLimiter,
  manhwaTabVisibleAtom,
} from "@/features/manhwa/session/state";
import type { MediaRequest } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { AccountButton } from "@/features/shell/AccountButton";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { currentCapabilitiesAtom } from "@/utils/capabilities/atoms";
import { serverKey } from "@/utils/capabilities/parse";
import { eventBus } from "@/utils/eventBus";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { spoken } from "@/utils/media/format";
import { fromManhwaSeries } from "@/utils/media/fromManhwa";
import { fromSeerr, seerrKey } from "@/utils/media/fromSeerr";
import { manhwaRequestsOn, searchSections } from "./gating";
import { type SearchScope, type SeerrTitle, scopeShows } from "./model";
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
import { SEARCH_REQUESTS_HREF, searchManhwaSeriesHref } from "./routes";
import {
  DiscoverShelf,
  RecentRow,
  readDetail,
  Section,
  SkeletonRows,
} from "./SearchSections";
import { StatusPill } from "./StatusPill";
import { useDebouncedValue } from "./useDebouncedValue";
import { useRequestSheet } from "./useRequestSheet";
import {
  useAddSearch,
  useDiscover,
  useMoreSearch,
  useMyRequests,
  useReadSearch,
  useWatchSearch,
} from "./useSearchData";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 110 : 32;
const ROW_IMAGE_REQUEST = RESULT_ROW_IMAGE_WIDTH * 2;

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

  // The system's own search field, so iOS 26's search tab behaves as elsewhere.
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

  // A second tap on the Search tab focuses the field. Coming from another
  // tab does not: the keyboard would cover Discover and Your requests.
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

  const cardOptions = { api, t, posterWidth: ROW_IMAGE_REQUEST };
  const watchRows = show.watch ? jellyfinRows(watch.titles, cardOptions) : [];
  const episodeRows = show.watch
    ? jellyfinRows(watch.episodes, cardOptions)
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
  const addManhwa = sections.addManhwa && show.read;
  const nothing = libraryCount === 0 && addRows.length === 0 && !addManhwa;

  const requestRows = (requests.data?.pages[0]?.results ??
    []) as MediaRequest[];
  const startEmpty =
    recent.length === 0 &&
    !sections.discover &&
    !addManhwa &&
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

            {addManhwa ? (
              <ManhwaRequestsSection
                first={recent.length === 0 && requestRows.length === 0}
                onOpen={openManhwa}
              />
            ) : null}

            {/* Read's + lands on the Read scope: its shelves come before Discover. */}
            {addManhwa && (effectiveScope === "read" || !sections.discover) ? (
              <ManhwaBrowseShelves
                first={recent.length === 0 && requestRows.length === 0}
                onOpen={openManhwa}
              />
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
      </ScrollView>
      {sheet}
      {manhwaSheet.sheet}
    </>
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
