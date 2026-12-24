import { useQueryClient } from "@tanstack/react-query";
import { type Href, useLocalSearchParams, useNavigation } from "expo-router";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { ManhwaAddSection } from "@/features/manhwa/requests/ManhwaAddSection";
import { ManhwaRequestRow } from "@/features/manhwa/requests/ManhwaRequestRow";
import {
  ManhwaGenreShelf,
  ManhwaStartSections,
} from "@/features/manhwa/requests/ManhwaSearchSections";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import {
  StatusBackdrop,
  TabRootHeader,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import useRouter from "@/hooks/useAppRouter";
import { PullRefreshControl } from "@/modules/pull-refresh";
import { eventBus } from "@/utils/eventBus";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { spoken } from "@/utils/media/format";
import { AddTitlesSection } from "./AddTitlesSection";
import { GenreShelf, GenreShelfSkeleton } from "./GenreShelf";
import { type SearchScope } from "./model";
import { OfflineSearch } from "./OfflineSearch";
import { RequestRow } from "./RequestRow";
import {
  RESULT_ROW_IMAGE_WIDTH,
  ResultRow,
  ResultSeparator,
} from "./ResultRow";
import { DISCOVER_TITLES, moreKind, watchDetail } from "./resultRows";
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
import { USES_SYSTEM_SEARCH_FIELD } from "./systemSearchField";
import { useSearchPage } from "./useSearchPage";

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
  const miniBars = useMiniBarsSpace();
  const { scrollY, onScroll } = useTabRootScroll();
  const params = useLocalSearchParams<{ q?: string }>();
  const queryClient = useQueryClient();
  const selectHaptic = useTideHaptic("select");
  const page = useSearchPage({ q: params.q, imageWidth: ROW_IMAGE_REQUEST });
  const {
    sections,
    text,
    setText,
    placeholder,
    query,
    recent,
    remember,
    requestRows,
    startEmpty,
    watchRows,
    episodeRows,
    readRows,
    moreRows,
    addRows,
    addManhwa,
    libraryCount,
    expanded,
    shown,
    open,
    openSeerr,
    openManhwa,
    openRequest,
  } = page;

  // iOS 26: the system field, which sits in the tab bar; elsewhere the page's
  // own field under the tab header (`systemSearchField.ts`).
  const searchBar = useRef<HeaderSearchBar>(null);
  const field = useRef<TextInputInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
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

  if (!page.ready) return null;

  // Offline swaps only the body: the field stays mounted, keyboard and all.
  const { offline } = page;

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
            { paddingBottom: insets.bottom + BOTTOM_CLEARANCE + miniBars },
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
                      selected={page.scope === value}
                      onPress={() => {
                        if (value !== page.scope) selectHaptic();
                        page.setScope(value);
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
                        onSeeAll={page.forgetAll}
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
                            onRemove={() => page.forget(entry)}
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
                              onOpen={openRequest}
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
                  (page.scope === "manhwa" || !sections.discover) ? (
                    <ManhwaStartSections
                      first={recent.length === 0 && requestRows.length === 0}
                      onOpen={openManhwa}
                    />
                  ) : null}

                  {sections.discover
                    ? page.discoverRows.map((row, index) => (
                        <Fragment key={row.key}>
                          {row.loading ? (
                            <HomeRowSkeleton shape='poster' />
                          ) : (
                            <DiscoverShelf
                              title={DISCOVER_TITLES[row.key](t)}
                              titles={row.titles}
                              mixed={!row.media && !page.onlyMedia}
                              first={
                                index === 0 &&
                                recent.length === 0 &&
                                requestRows.length === 0
                              }
                              onOpen={openSeerr}
                              onSeeAll={() =>
                                router.push(
                                  searchDiscoverHref(row.key, page.onlyMedia),
                                )
                              }
                            />
                          )}
                          {/* Genres right under the first row, as Seerr's own Discover. */}
                          {index === 0
                            ? page.genreShelves.map((genres) =>
                                genres.loading ? (
                                  <GenreShelfSkeleton key={genres.media} />
                                ) : (
                                  <GenreShelf
                                    key={genres.media}
                                    title={genres.title}
                                    tiles={genres.tiles}
                                    onOpen={genres.onOpen}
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
                              {...page.studioShelf}
                            />
                          ) : null}
                          {row.key === "popular_tv" ? (
                            <GenreShelf
                              title={t("adafin.search.networks")}
                              {...page.networkShelf}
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
                          page.manhwaVisible
                            ? t("adafin.search.start_message_all")
                            : t("adafin.search.start_message")
                        }
                      />
                    </View>
                  ) : null}
                </>
              ) : (
                <>
                  {page.failed ? (
                    <View style={styles.failed}>
                      <TideText variant='secondary' color='text2'>
                        {t("adafin.search.failed")}
                      </TideText>
                      <Button
                        variant='secondary'
                        label={t("adafin.search.retry")}
                        onPress={page.retry}
                      />
                    </View>
                  ) : null}

                  {libraryCount === 0 && page.waiting ? <SkeletonRows /> : null}

                  {watchRows.length > 0 ? (
                    <Section
                      title={t("adafin.shell.watch")}
                      count={watchRows.length}
                      first
                      expanded={expanded.watch}
                      onExpand={() => page.expand("watch")}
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
                      onExpand={() => page.expand("read")}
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
                      onExpand={() => page.expand("episodes")}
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
                      onExpand={() => page.expand("more")}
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
                                getItemImageUrl(page.api, item, "primary", {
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

                  <AddTitlesSection
                    titles={addRows}
                    first={libraryCount === 0}
                    onOpen={openSeerr}
                  />

                  {addManhwa ? (
                    <ManhwaAddSection
                      query={query}
                      first={libraryCount === 0 && addRows.length === 0}
                      onOpen={openManhwa}
                    />
                  ) : null}

                  {page.empty ? (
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
      {page.sheets.seerr}
      {page.sheets.manhwa}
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
  recentLine: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tide.line,
    marginLeft: layout.screenMargin + 27,
  },
});
