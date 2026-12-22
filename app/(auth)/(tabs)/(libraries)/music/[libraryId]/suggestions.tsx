import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { MusicAlbumCard } from "@/features/music/MusicAlbumCard";
import { useMusicLibraryId } from "@/features/music/MusicLibraryContext";
import { useMusicRefresh } from "@/features/music/MusicPagedList";
import { MusicShelf, MusicTrackSection } from "@/features/music/MusicSections";
import {
  MusicHomeSkeleton,
  MusicLoadFailed,
  MusicMessage,
  musicLibraryGate,
} from "@/features/music/MusicStates";
import { MusicTrackTile } from "@/features/music/MusicTrackTile";
import { useMusicBottomPadding } from "@/features/music/useMusicBottomPadding";
import { useTrackSheets } from "@/features/music/useTrackSheets";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

export default function SuggestionsScreen() {
  const libraryId = useMusicLibraryId();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const paddingBottom = useMusicBottomPadding();

  const { onTrackOptionsPress, renderSheets } = useTrackSheets();

  const isReady = Boolean(api && user?.Id && libraryId);

  // Latest audio is grouped into the most recently added albums by Jellyfin.
  const {
    data: latestAlbums,
    isPending: loadingLatest,
    isError: isLatestError,
    refetch: refetchLatest,
  } = useQuery({
    queryKey: ["music-latest", libraryId, user?.Id],
    queryFn: async () => {
      const libraryApi = getLibraryApi(api!);
      const response = await libraryApi.getLatestMedia({
        userId: user!.Id!,
        parentId: libraryId,
        includeItemTypes: ["Audio"],
        limit: 20,
        fields: ["PrimaryImageAspectRatio"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
      });

      if (Array.isArray(response.data) && response.data.length > 0) {
        return response.data;
      }

      // Some servers do not group latest audio into albums.
      const fallback = await libraryApi.getItems({
        userId: user!.Id!,
        parentId: libraryId,
        includeItemTypes: ["MusicAlbum"],
        sortBy: ["DateCreated"],
        sortOrder: ["Descending"],
        limit: 20,
        recursive: true,
        fields: ["PrimaryImageAspectRatio", "SortName"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
        enableTotalRecordCount: false,
      });
      return fallback.data.Items || [];
    },
    enabled: isReady,
  });

  // Matches web: SortBy=DatePlayed, Filters=IsPlayed
  const {
    data: recentlyPlayed,
    isPending: loadingRecentlyPlayed,
    isError: isRecentlyPlayedError,
    refetch: refetchRecentlyPlayed,
  } = useQuery({
    queryKey: ["music-recently-played", libraryId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: libraryId,
        includeItemTypes: ["Audio"],
        sortBy: ["DatePlayed"],
        sortOrder: ["Descending"],
        limit: 10,
        recursive: true,
        fields: ["PrimaryImageAspectRatio", "SortName"],
        filters: ["IsPlayed"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
        enableTotalRecordCount: false,
      });
      return response.data.Items || [];
    },
    enabled: isReady,
  });

  // Matches web: SortBy=PlayCount, Filters=IsPlayed
  const {
    data: frequentlyPlayed,
    isPending: loadingFrequent,
    isError: isFrequentError,
    refetch: refetchFrequent,
  } = useQuery({
    queryKey: ["music-frequently-played", libraryId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: libraryId,
        includeItemTypes: ["Audio"],
        sortBy: ["PlayCount"],
        sortOrder: ["Descending"],
        limit: 10,
        recursive: true,
        fields: ["PrimaryImageAspectRatio", "SortName"],
        filters: ["IsPlayed"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
        enableTotalRecordCount: false,
      });
      return response.data.Items || [];
    },
    enabled: isReady,
  });

  const refetchAll = useCallback(
    () =>
      Promise.all([
        refetchLatest(),
        refetchRecentlyPlayed(),
        refetchFrequent(),
      ]),
    [refetchLatest, refetchRecentlyPlayed, refetchFrequent],
  );
  const refreshControl = useMusicRefresh(refetchAll);

  const gate = musicLibraryGate(!!api && !!user?.Id, libraryId, t);
  if (gate) return gate;

  const played = recentlyPlayed ?? [];
  const added = latestAlbums ?? [];
  const favorites = frequentlyPlayed ?? [];

  if (played.length + added.length + favorites.length === 0) {
    if (loadingLatest || loadingRecentlyPlayed || loadingFrequent) {
      return (
        <View style={styles.page}>
          <MusicHomeSkeleton />
        </View>
      );
    }
    // Saved suggestions win over an error, so the page works offline.
    if (isLatestError || isRecentlyPlayedError || isFrequentError) {
      return <MusicLoadFailed onRetry={() => void refetchAll()} />;
    }
    return (
      <MusicMessage
        title={t("music.no_suggestions")}
        message={t("music.no_suggestions_message")}
      />
    );
  }

  return (
    <View style={styles.page}>
      <ScrollView
        contentContainerStyle={{ paddingBottom }}
        refreshControl={refreshControl}
      >
        {played.length > 0 ? (
          <MusicShelf
            first
            title={t("music.recently_played")}
            items={played}
            renderItem={(track) => (
              <MusicTrackTile
                track={track}
                queue={played}
                onOptionsPress={onTrackOptionsPress}
              />
            )}
          />
        ) : null}
        {added.length > 0 ? (
          <MusicShelf
            first={played.length === 0}
            title={t("music.recently_added")}
            items={added}
            renderItem={(album) => <MusicAlbumCard album={album} />}
          />
        ) : null}
        {favorites.length > 0 ? (
          <MusicTrackSection
            title={t("music.frequently_played")}
            tracks={favorites}
            onOptionsPress={onTrackOptionsPress}
          />
        ) : null}
      </ScrollView>
      {renderSheets()}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
