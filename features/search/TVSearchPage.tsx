import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { aspect, radii } from "@/design/space";
import { TVDiscover } from "@/features/seerr/discover/TVDiscover";
import type { DiscoverSlider, PersonResult } from "@/features/seerr/types";
import { TvSearchView } from "@/modules/tv-search";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { scaleSize } from "@/utils/scaleSize";
import type { SeerrTitle } from "./model";
import { TVSearchField } from "./TVSearchField";
import { TVSearchSection } from "./TVSearchSection";
import { TVSeerrSearchResults } from "./TVSeerrSearchResults";

// Under the TV's bar, which is drawn over the page.
const TOP_PADDING = scaleSize(200);
// Only the bar: the tvOS grid keyboard presents as its own overlay.
const SEARCH_AREA_HEIGHT = 250;
const SKELETON_CARDS = 7;

const TVLoadingSkeleton: React.FC = () => {
  const { padding, posters, gaps } = useScaledTVSizes();
  return (
    <View
      style={[
        styles.skeleton,
        { paddingLeft: padding.horizontal, gap: gaps.item },
      ]}
    >
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <View
          key={index}
          style={[styles.skeletonCard, { width: posters.poster }]}
        />
      ))}
    </View>
  );
};

/** Whose rows come before what can be requested: a search is mostly for a title. */
const TITLE_SECTIONS = new Set(["movies", "series", "episodes", "collections"]);

export interface TVSearchSort {
  /** The sort chosen now. */
  label: string;
  onPress: () => void;
}

export interface TVSearchPageProps {
  search: string;
  setSearch: (text: string) => void;
  debouncedSearch: string;
  movies?: BaseItemDto[];
  series?: BaseItemDto[];
  episodes?: BaseItemDto[];
  collections?: BaseItemDto[];
  actors?: BaseItemDto[];
  studios?: BaseItemDto[];
  artists?: BaseItemDto[];
  albums?: BaseItemDto[];
  songs?: BaseItemDto[];
  playlists?: BaseItemDto[];
  loading: boolean;
  noResults: boolean;
  onItemPress: (item: BaseItemDto) => void;
  onItemLongPress?: (item: BaseItemDto) => void;
  sort?: TVSearchSort;
  /** Films and shows can be requested here. */
  canRequest: boolean;
  /** Found, but not in the library. */
  requestable?: SeerrTitle[];
  seerrPersons?: PersonResult[];
  seerrLoading?: boolean;
  onRequestablePress?: (item: SeerrTitle) => void;
  onSeerrPersonPress?: (item: PersonResult) => void;
  discoverSliders?: DiscoverSlider[];
  browseLoading?: boolean;
}

export const TVSearchPage: React.FC<TVSearchPageProps> = ({
  setSearch,
  debouncedSearch,
  movies,
  series,
  episodes,
  collections,
  actors,
  studios,
  artists,
  albums,
  songs,
  playlists,
  loading,
  noResults,
  onItemPress,
  onItemLongPress,
  sort,
  canRequest,
  requestable = [],
  seerrPersons = [],
  seerrLoading = false,
  onRequestablePress,
  onSeerrPersonPress,
  discoverSliders,
  browseLoading = false,
}) => {
  const sizes = useScaledTVSizes();
  const { t } = useTranslation();
  const [api] = useAtom(apiAtom);

  const getImageUrl = useMemo(() => {
    return (item: BaseItemDto): string | undefined => {
      if (!api) return undefined;
      const url = getItemImageUrl(api, item, "primary", {
        width: sizes.posters.poster,
      });
      return url ?? undefined;
    };
  }, [api, sizes.posters.poster]);

  const sections = useMemo(() => {
    const allSections: {
      key: string;
      title: string;
      items: BaseItemDto[] | undefined;
      orientation?: "horizontal" | "vertical";
    }[] = [
      { key: "movies", title: t("search.movies"), items: movies },
      { key: "series", title: t("search.series"), items: series },
      {
        key: "episodes",
        title: t("search.episodes"),
        items: episodes,
        orientation: "horizontal" as const,
      },
      {
        key: "collections",
        title: t("search.collections"),
        items: collections,
      },
      { key: "actors", title: t("search.actors"), items: actors },
      {
        key: "studios",
        title: t("search.studios"),
        items: studios,
        orientation: "horizontal" as const,
      },
      { key: "artists", title: t("search.artists"), items: artists },
      { key: "albums", title: t("search.albums"), items: albums },
      { key: "songs", title: t("search.songs"), items: songs },
      { key: "playlists", title: t("search.playlists"), items: playlists },
    ];

    return allSections.filter((s) => s.items && s.items.length > 0);
  }, [
    movies,
    series,
    episodes,
    collections,
    actors,
    studios,
    artists,
    albums,
    songs,
    playlists,
    t,
  ]);

  const asked = debouncedSearch.length > 0;
  // The library's own people come with what they are in.
  const persons = actors?.length ? [] : seerrPersons;
  const nothing = noResults && requestable.length === 0 && persons.length === 0;
  const waiting = asked ? loading || (seerrLoading && nothing) : browseLoading;
  const discovers = canRequest && Boolean(discoverSliders?.length);
  const sortPill = sort ? (
    <TVPill
      icon='sort'
      label={sort.label}
      accessibilityLabel={`${t("library.filters.sort_by")}: ${sort.label}`}
      onPress={sort.onPress}
    />
  ) : null;
  const rowsOf = (kept: typeof sections) =>
    kept.map((section) => (
      <TVSearchSection
        key={section.key}
        title={section.title}
        items={section.items!}
        orientation={section.orientation || "vertical"}
        onItemPress={onItemPress}
        // The long press marks an item played, which a studio is not.
        onItemLongPress={
          section.key === "studios" ? undefined : onItemLongPress
        }
        imageUrlGetter={
          ["actors", "artists", "albums", "songs", "playlists"].includes(
            section.key,
          )
            ? getImageUrl
            : undefined
        }
      />
    ));

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        {/* The native module is Apple-only: a TextInput on Android TV. */}
        {Platform.OS === "ios" ? (
          // The native tvOS search bar centers itself: no horizontal margin.
          <>
            <TvSearchView
              style={styles.appleField}
              placeholder={t("search.search")}
              onChangeText={(e) => setSearch(e.nativeEvent.text)}
            />
            <View
              style={[
                styles.appleSort,
                { paddingHorizontal: sizes.padding.horizontal },
              ]}
            >
              {sortPill}
            </View>
          </>
        ) : (
          // Beside the field, so that down goes straight to the results.
          <View
            style={[
              styles.fieldRow,
              { paddingHorizontal: sizes.padding.horizontal },
            ]}
          >
            <View style={styles.field}>
              <TVSearchField
                placeholder={t(
                  canRequest
                    ? "adafin.search.placeholder_tv"
                    : "adafin.search.placeholder",
                )}
                onChangeText={setSearch}
              />
            </View>
            {sortPill}
          </View>
        )}
        {!asked && discovers ? (
          <TVText
            color='text2'
            style={{ paddingHorizontal: sizes.padding.horizontal }}
          >
            {t("adafin.search.browse_note_tv")}
          </TVText>
        ) : null}
      </View>

      <ScrollView
        {...TV_SNAPS}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardDismissMode='on-drag'
        contentContainerStyle={styles.content}
      >
        {waiting ? <TVLoadingSkeleton /> : null}

        {asked && !loading ? (
          <View style={styles.sections}>
            {rowsOf(sections.filter(({ key }) => TITLE_SECTIONS.has(key)))}
            <TVSeerrSearchResults
              titles={requestable}
              persons={persons}
              onTitlePress={onRequestablePress || (() => {})}
              onPersonPress={onSeerrPersonPress || (() => {})}
            />
            {rowsOf(sections.filter(({ key }) => !TITLE_SECTIONS.has(key)))}
          </View>
        ) : null}

        {asked || waiting ? null : discovers ? (
          <TVDiscover sliders={discoverSliders} />
        ) : sections.length > 0 ? (
          <View style={styles.sections}>{rowsOf(sections)}</View>
        ) : (
          <TVPageNote
            title={t("adafin.search.start_title")}
            message={t("adafin.search.start_message")}
          />
        )}
        {asked && !waiting && nothing ? (
          <TVPageNote
            title={t("adafin.search.no_results", { query: debouncedSearch })}
            message={t("adafin.search.no_results_message")}
          />
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  top: {
    paddingTop: TOP_PADDING,
    paddingBottom: scaleSize(24),
    gap: scaleSize(24),
  },
  appleField: { width: "100%", height: SEARCH_AREA_HEIGHT },
  appleSort: { flexDirection: "row", justifyContent: "flex-end" },
  fieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(24),
  },
  field: { flex: 1 },
  content: { paddingBottom: scaleSize(120) },
  sections: { gap: scaleSize(36) },
  skeleton: { flexDirection: "row", paddingTop: scaleSize(64) },
  skeletonCard: {
    aspectRatio: aspect.poster,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
});
