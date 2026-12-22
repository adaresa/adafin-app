import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";
import { MusicAlbumCard } from "@/features/music/MusicAlbumCard";
import {
  MusicArtistHero,
  useArtistHeroHeight,
} from "@/features/music/MusicArtistHero";
import { MusicPlayActions } from "@/features/music/MusicPlayActions";
import { MusicShelf, MusicTrackSection } from "@/features/music/MusicSections";
import {
  MusicArtistSkeleton,
  MusicLoadFailed,
} from "@/features/music/MusicStates";
import { useMusicBottomPadding } from "@/features/music/useMusicBottomPadding";
import { useMusicHeader } from "@/features/music/useMusicHeader";
import { useTrackSheets } from "@/features/music/useTrackSheets";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

const TOP_TRACKS = 10;

export default function ArtistDetailScreen() {
  const { artistId } = useLocalSearchParams<{ artistId: string }>();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const heroHeight = useArtistHeroHeight();
  const paddingBottom = useMusicBottomPadding();
  const { onTrackOptionsPress, renderSheets } = useTrackSheets();

  const artistQuery = useQuery({
    queryKey: ["music-artist", artistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItem({
        userId: user?.Id,
        itemId: artistId!,
      });
      return response.data;
    },
    enabled: !!api && !!user?.Id && !!artistId,
  });

  const albumsQuery = useQuery({
    queryKey: ["music-artist-albums", artistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        artistIds: [artistId!],
        includeItemTypes: ["MusicAlbum"],
        sortBy: ["ProductionYear", "SortName"],
        sortOrder: ["Descending", "Ascending"],
        recursive: true,
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!artistId,
  });

  // The most played first, and songs nobody has played yet after them: an
  // artist new to the listener still has something to play.
  const tracksQuery = useQuery({
    queryKey: ["music-artist-top-tracks", artistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        artistIds: [artistId!],
        includeItemTypes: ["Audio"],
        sortBy: ["PlayCount", "SortName"],
        sortOrder: ["Descending", "Ascending"],
        limit: TOP_TRACKS,
        recursive: true,
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!artistId,
  });

  const artist = artistQuery.data;
  const { onScroll, onTitleLayout } = useMusicHeader(artist?.Name);
  const albums = albumsQuery.data ?? [];
  const tracks = tracksQuery.data ?? [];
  const imageUrl = useMemo(
    () => getItemImageUrl(api, artist, "primary", { width: heroHeight }),
    [api, artist, heroHeight],
  );

  if (!artist) {
    if (artistQuery.isPending && !artistQuery.isError) {
      return <MusicArtistSkeleton />;
    }
    return (
      <MusicLoadFailed
        onRetry={() => {
          void artistQuery.refetch();
          void albumsQuery.refetch();
          void tracksQuery.refetch();
        }}
      />
    );
  }

  const played = tracks.some((track) => track.UserData?.PlayCount);
  const settled = !albumsQuery.isPending && !tracksQuery.isPending;
  const empty = settled && albums.length === 0 && tracks.length === 0;

  return (
    <View style={styles.page}>
      <ScrollView
        // The picture runs under the bar.
        contentInsetAdjustmentBehavior='never'
        contentContainerStyle={{ paddingBottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <MusicArtistHero
          name={artist.Name ?? ""}
          onTitleLayout={onTitleLayout}
          meta={
            albums.length > 0
              ? t("music.album_count", { count: albums.length })
              : ""
          }
          uri={imageUrl}
          actions={empty ? null : <MusicPlayActions tracks={tracks} />}
        />
        {tracks.length > 0 ? (
          <MusicTrackSection
            title={played ? t("music.top_tracks") : t("music.tabs.tracks")}
            tracks={tracks}
            onOptionsPress={onTrackOptionsPress}
          />
        ) : null}
        {albums.length > 0 ? (
          <MusicShelf
            title={t("music.tabs.albums")}
            items={albums}
            renderItem={(album) => (
              <MusicAlbumCard
                album={album}
                detail={
                  album.ProductionYear
                    ? String(album.ProductionYear)
                    : undefined
                }
              />
            )}
          />
        ) : null}
        {empty ? <EmptyState title={t("music.artist_empty")} /> : null}
      </ScrollView>
      {renderSheets()}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
