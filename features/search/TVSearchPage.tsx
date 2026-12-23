import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { aspect, radii } from "@/design/space";
import { TVDiscover } from "@/features/seerr/discover/TVDiscover";
import type {
  DiscoverSlider,
  MovieResult,
  PersonResult,
  TvResult,
} from "@/features/seerr/types";
import { TvSearchView } from "@/modules/tv-search";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { scaleSize } from "@/utils/scaleSize";
import { TVSearchField } from "./TVSearchField";
import { TVSearchSection } from "./TVSearchSection";
import {
  type TVSearchSortButtons,
  TVSearchTabBadges,
} from "./TVSearchTabBadges";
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

type SearchType = "Library" | "Discover";

interface TVSearchPageProps {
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
  searchType: SearchType;
  setSearchType: (type: SearchType) => void;
  showDiscover: boolean;
  sortButtons?: TVSearchSortButtons;
  seerrMovies?: MovieResult[];
  seerrTv?: TvResult[];
  seerrPersons?: PersonResult[];
  seerrLoading?: boolean;
  seerrNoResults?: boolean;
  onSeerrMoviePress?: (item: MovieResult) => void;
  onSeerrTvPress?: (item: TvResult) => void;
  onSeerrPersonPress?: (item: PersonResult) => void;
  discoverSliders?: DiscoverSlider[];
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
  searchType,
  setSearchType,
  showDiscover,
  sortButtons,
  seerrMovies = [],
  seerrTv = [],
  seerrPersons = [],
  seerrLoading = false,
  seerrNoResults = false,
  onSeerrMoviePress,
  onSeerrTvPress,
  onSeerrPersonPress,
  discoverSliders,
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
  const isLibraryMode = searchType === "Library";
  const isDiscoverMode = searchType === "Discover";
  const currentLoading = isLibraryMode ? loading : seerrLoading;
  const currentNoResults = isLibraryMode ? noResults : seerrNoResults;

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        {/* The native module is Apple-only: a TextInput on Android TV. */}
        {Platform.OS === "ios" ? (
          // The native tvOS search bar centers itself: no horizontal margin.
          <TvSearchView
            style={styles.appleField}
            placeholder={t("search.search")}
            onChangeText={(e) => setSearch(e.nativeEvent.text)}
          />
        ) : (
          <View style={{ paddingHorizontal: sizes.padding.horizontal }}>
            <TVSearchField
              placeholder={t(
                showDiscover
                  ? "adafin.search.placeholder_tv"
                  : "adafin.search.placeholder",
              )}
              onChangeText={setSearch}
            />
          </View>
        )}
      </View>

      <ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardDismissMode='on-drag'
        contentContainerStyle={styles.content}
      >
        {showDiscover || sortButtons ? (
          <View style={{ marginHorizontal: sizes.padding.horizontal }}>
            <TVSearchTabBadges
              searchType={searchType}
              setSearchType={setSearchType}
              showDiscover={showDiscover}
              sortButtons={sortButtons}
            />
          </View>
        ) : null}

        {currentLoading ? <TVLoadingSkeleton /> : null}

        {isLibraryMode && !loading ? (
          <View style={styles.sections}>
            {sections.map((section) => (
              <TVSearchSection
                key={section.key}
                title={section.title}
                items={section.items!}
                orientation={section.orientation || "vertical"}
                // Never auto-focus a result: hasTVPreferredFocus would take the focus
                // from the search field on every keystroke.
                isFirstSection={false}
                onItemPress={onItemPress}
                // The long press marks an item played, which a studio is not.
                onItemLongPress={
                  section.key === "studios" ? undefined : onItemLongPress
                }
                imageUrlGetter={
                  ["artists", "albums", "songs", "playlists"].includes(
                    section.key,
                  )
                    ? getImageUrl
                    : undefined
                }
              />
            ))}
          </View>
        ) : null}

        {isDiscoverMode && !seerrLoading ? (
          asked ? (
            <TVSeerrSearchResults
              movieResults={seerrMovies}
              tvResults={seerrTv}
              personResults={seerrPersons}
              onMoviePress={onSeerrMoviePress || (() => {})}
              onTvPress={onSeerrTvPress || (() => {})}
              onPersonPress={onSeerrPersonPress || (() => {})}
            />
          ) : (
            <TVDiscover sliders={discoverSliders} />
          )
        ) : null}

        {isLibraryMode && !asked ? (
          <TVSearchNote
            title={t("adafin.search.start_title")}
            message={t("adafin.search.start_message")}
          />
        ) : null}
        {!currentLoading && currentNoResults && asked ? (
          <TVSearchNote
            title={t("adafin.search.no_results", { query: debouncedSearch })}
            message={t("adafin.search.no_results_message")}
          />
        ) : null}
      </ScrollView>
    </View>
  );
};

function TVSearchNote({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.note}>
      <TVText variant='heading' style={styles.centred}>
        {title}
      </TVText>
      <TVText color='text2' style={styles.centred}>
        {message}
      </TVText>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  top: { paddingTop: TOP_PADDING, paddingBottom: scaleSize(24) },
  appleField: { width: "100%", height: SEARCH_AREA_HEIGHT },
  content: { paddingBottom: scaleSize(120) },
  sections: { gap: scaleSize(36) },
  note: {
    alignItems: "center",
    gap: scaleSize(12),
    paddingTop: scaleSize(120),
  },
  centred: { textAlign: "center" },
  skeleton: { flexDirection: "row", paddingTop: scaleSize(64) },
  skeletonCard: {
    aspectRatio: aspect.poster,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
});
