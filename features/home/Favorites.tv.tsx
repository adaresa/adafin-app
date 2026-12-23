import type { BaseItemKind } from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { TVBelowTabBar } from "@/components/tv/TVBelowTabBar";
import { TVMessage } from "@/components/tv/TVMessage";
import { TV_SNAPS } from "@/constants/TVScroll";
import { InfiniteScrollingCollectionList } from "@/features/home/InfiniteScrollingCollectionList.tv";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { scaleSize } from "@/utils/scaleSize";

type FavoriteTypes =
  | "Series"
  | "Movie"
  | "Episode"
  | "Video"
  | "BoxSet"
  | "Playlist";
type EmptyState = Record<FavoriteTypes, boolean>;

export const Favorites = () => {
  const { t } = useTranslation();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  // Sign-out clears the session while this tab stays mounted.
  const hasSession = !!api && !!user?.Id;
  const pageSize = 20;
  const [emptyState, setEmptyState] = useState<EmptyState>({
    Series: false,
    Movie: false,
    Episode: false,
    Video: false,
    BoxSet: false,
    Playlist: false,
  });

  const fetchFavoritesByType = useCallback(
    async (
      itemType: BaseItemKind,
      startIndex: number = 0,
      limit: number = 20,
    ) => {
      // Throw: an empty page would be cached as a success into the next session.
      if (!api || !user?.Id) {
        throw new Error("Favorites requested without a session");
      }
      const response = await getLibraryApi(api).getItems({
        userId: user?.Id,
        sortBy: ["SeriesSortName", "SortName"],
        sortOrder: ["Ascending"],
        filters: ["IsFavorite"],
        recursive: true,
        fields: ["PrimaryImageAspectRatio"],
        collapseBoxSetItems: false,
        excludeLocationTypes: ["Virtual"],
        enableTotalRecordCount: false,
        startIndex: startIndex,
        limit: limit,
        includeItemTypes: [itemType],
      });
      const items = response.data.Items || [];

      if (startIndex === 0) {
        setEmptyState((prev) => ({
          ...prev,
          [itemType as FavoriteTypes]: items.length === 0,
        }));
      }

      return items;
    },
    [api, user],
  );

  useEffect(() => {
    setEmptyState({
      Series: false,
      Movie: false,
      Episode: false,
      Video: false,
      BoxSet: false,
      Playlist: false,
    });
  }, [api, user]);

  const areAllEmpty = () => {
    const loadedCategories = Object.values(emptyState);
    return (
      loadedCategories.length > 0 &&
      loadedCategories.every((isEmpty) => isEmpty)
    );
  };

  const fetchFavoriteSeries = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("Series", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );
  const fetchFavoriteMovies = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("Movie", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );
  const fetchFavoriteEpisodes = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("Episode", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );
  const fetchFavoriteVideos = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("Video", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );
  const fetchFavoriteBoxsets = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("BoxSet", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );
  const fetchFavoritePlaylists = useCallback(
    ({ pageParam }: { pageParam: number }) =>
      fetchFavoritesByType("Playlist", pageParam, pageSize),
    [fetchFavoritesByType, pageSize],
  );

  if (areAllEmpty())
    return (
      <TVMessage
        title={t("favorites.noDataTitle")}
        message={t("favorites.noData")}
      />
    );

  return (
    <TVBelowTabBar>
      <ScrollView
        {...TV_SNAPS}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.rows}
      >
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoriteSeries}
          queryKey={["home", "favorites", "series"]}
          title={t("favorites.series")}
          hideIfEmpty
          enabled={hasSession}
          pageSize={pageSize}
        />
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoriteMovies}
          queryKey={["home", "favorites", "movies"]}
          title={t("favorites.movies")}
          hideIfEmpty
          enabled={hasSession}
          orientation='vertical'
          pageSize={pageSize}
        />
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoriteEpisodes}
          queryKey={["home", "favorites", "episodes"]}
          title={t("favorites.episodes")}
          hideIfEmpty
          enabled={hasSession}
          pageSize={pageSize}
        />
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoriteVideos}
          queryKey={["home", "favorites", "videos"]}
          title={t("favorites.videos")}
          hideIfEmpty
          enabled={hasSession}
          pageSize={pageSize}
        />
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoriteBoxsets}
          queryKey={["home", "favorites", "boxsets"]}
          title={t("favorites.boxsets")}
          hideIfEmpty
          enabled={hasSession}
          pageSize={pageSize}
        />
        <InfiniteScrollingCollectionList
          queryFn={fetchFavoritePlaylists}
          queryKey={["home", "favorites", "playlists"]}
          title={t("favorites.playlists")}
          hideIfEmpty
          enabled={hasSession}
          pageSize={pageSize}
        />
      </ScrollView>
    </TVBelowTabBar>
  );
};

const styles = StyleSheet.create({
  rows: {
    gap: scaleSize(40),
    paddingTop: scaleSize(32),
    paddingBottom: scaleSize(120),
  },
});
