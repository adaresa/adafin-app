import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MUSIC_GRID_MIN_CELL } from "@/constants/Music";
import { tide } from "@/design/colors";
import { layout } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { MusicAlbumCard } from "@/features/music/MusicAlbumCard";
import { useMusicLibraryId } from "@/features/music/MusicLibraryContext";
import { MusicPagedList } from "@/features/music/MusicPagedList";
import {
  MusicGridSkeleton,
  MusicLoadFailed,
  MusicMessage,
  musicLibraryGate,
} from "@/features/music/MusicStates";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

const ITEMS_PER_PAGE = 40;

export default function AlbumsScreen() {
  const libraryId = useMusicLibraryId();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const grid = useGridLayout(layout.landscapeGap, MUSIC_GRID_MIN_CELL);

  const {
    data,
    isError,
    isPending,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["music-albums", libraryId, user?.Id],
    queryFn: async ({ pageParam = 0 }) => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: libraryId,
        includeItemTypes: ["MusicAlbum"],
        sortBy: ["SortName"],
        sortOrder: ["Ascending"],
        limit: ITEMS_PER_PAGE,
        startIndex: pageParam,
        recursive: true,
      });
      return {
        items: response.data.Items || [],
        totalCount: response.data.TotalRecordCount || 0,
        startIndex: pageParam,
      };
    },
    getNextPageParam: (lastPage) => {
      const nextStart = lastPage.startIndex + ITEMS_PER_PAGE;
      return nextStart < lastPage.totalCount ? nextStart : undefined;
    },
    initialPageParam: 0,
    enabled: !!api && !!user?.Id && !!libraryId,
  });

  const albums = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) || [];
  }, [data]);

  const gate = musicLibraryGate(!!api && !!user?.Id, libraryId, t);
  if (gate) return gate;

  if (albums.length === 0) {
    // Saved albums win over an error, so the grid works offline.
    if (isError) return <MusicLoadFailed onRetry={() => void refetch()} />;
    if (isPending) {
      return (
        <View style={styles.page}>
          <MusicGridSkeleton columns={grid.columns} width={grid.cellWidth} />
        </View>
      );
    }
    return <MusicMessage title={t("music.no_albums")} />;
  }

  return (
    <MusicPagedList
      items={albums}
      columns={grid.columns}
      refetch={refetch}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
      renderItem={(album, index) => {
        // Each list column is an equal share of the window; the cell sits in
        // it where the grid's margins and gaps want it.
        const column = index % grid.columns;
        const left =
          insets.left +
          layout.screenMargin +
          column * (grid.cellWidth + grid.gap - width / grid.columns);
        return (
          <View style={[styles.cell, { paddingLeft: left }]}>
            <MusicAlbumCard album={album} width={grid.cellWidth} />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  cell: { paddingBottom: 20 },
});
