import { getArtistApi } from "@jellyfin/sdk/lib/utils/api";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { MusicArtistCard } from "@/features/music/MusicArtistCard";
import { useMusicLibraryId } from "@/features/music/MusicLibraryContext";
import { MusicPagedList } from "@/features/music/MusicPagedList";
import {
  MusicLoadFailed,
  MusicMessage,
  MusicRowsSkeleton,
  musicLibraryGate,
} from "@/features/music/MusicStates";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

// Web uses Limit=100
const ITEMS_PER_PAGE = 100;

export default function ArtistsScreen() {
  const libraryId = useMusicLibraryId();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();

  const isReady = Boolean(api && user?.Id && libraryId);

  const {
    data,
    isError,
    isPending,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["music-artists", libraryId, user?.Id],
    queryFn: async ({ pageParam = 0 }) => {
      const response = await getArtistApi(api!).getArtists({
        userId: user?.Id,
        parentId: libraryId,
        sortBy: ["SortName"],
        sortOrder: ["Ascending"],
        fields: ["PrimaryImageAspectRatio", "SortName"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
        limit: ITEMS_PER_PAGE,
        startIndex: pageParam,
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
    enabled: isReady,
  });

  const artists = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) || [];
  }, [data]);

  const gate = musicLibraryGate(!!api && !!user?.Id, libraryId, t);
  if (gate) return gate;

  if (artists.length === 0) {
    // Saved artists win over an error, so the list works offline.
    if (isError) return <MusicLoadFailed onRetry={() => void refetch()} />;
    if (isPending) {
      return (
        <View style={styles.page}>
          <MusicRowsSkeleton round />
        </View>
      );
    }
    return <MusicMessage title={t("music.no_artists")} />;
  }

  return (
    <MusicPagedList
      items={artists}
      refetch={refetch}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
      renderItem={(artist) => <MusicArtistCard artist={artist} />}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
