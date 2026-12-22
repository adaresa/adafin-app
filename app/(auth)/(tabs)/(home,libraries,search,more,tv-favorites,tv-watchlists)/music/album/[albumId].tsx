import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { SectionHeader } from "@/design/components/SectionHeader";
import {
  MusicDetailHero,
  useDetailCoverSize,
} from "@/features/music/MusicDetailHero";
import { MusicPlayActions } from "@/features/music/MusicPlayActions";
import {
  MusicDetailSkeleton,
  MusicLoadFailed,
} from "@/features/music/MusicStates";
import { MusicTrackItem } from "@/features/music/MusicTrackItem";
import {
  albumArtistLine,
  albumRows,
  artistLine,
  totalRuntime,
} from "@/features/music/trackList";
import { useMusicBottomPadding } from "@/features/music/useMusicBottomPadding";
import { useMusicHeader } from "@/features/music/useMusicHeader";
import { useTrackSheets } from "@/features/music/useTrackSheets";
import useRouter from "@/hooks/useAppRouter";
import { isPermanentlyDownloaded } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

export default function AlbumDetailScreen() {
  const { albumId } = useLocalSearchParams<{ albumId: string }>();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const router = useRouter();
  const { t } = useTranslation();
  const coverSize = useDetailCoverSize();
  const paddingBottom = useMusicBottomPadding();
  const { onTrackOptionsPress, renderSheets } = useTrackSheets();

  const albumQuery = useQuery({
    queryKey: ["music-album", albumId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItem({
        userId: user?.Id,
        itemId: albumId!,
      });
      return response.data;
    },
    enabled: !!api && !!user?.Id && !!albumId,
  });

  const tracksQuery = useQuery({
    queryKey: ["music-album-tracks", albumId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: albumId,
        // By disc first: every disc's songs count from one.
        sortBy: ["ParentIndexNumber", "IndexNumber", "SortName"],
        sortOrder: ["Ascending"],
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!albumId,
  });

  const album = albumQuery.data;
  const { onScroll, onTitleLayout } = useMusicHeader(album?.Name);
  const tracks = tracksQuery.data;
  const imageUrl = useMemo(
    () => getItemImageUrl(api, album, "primary", { width: coverSize }),
    [api, album, coverSize],
  );
  const rows = useMemo(() => albumRows(tracks), [tracks]);

  const failed = !album
    ? !albumQuery.isPending || albumQuery.isError
    : !tracks && tracksQuery.isError;
  if (failed) {
    return (
      <MusicLoadFailed
        onRetry={() => {
          void albumQuery.refetch();
          void tracksQuery.refetch();
        }}
      />
    );
  }
  if (!album || !tracks) return <MusicDetailSkeleton />;

  const artist = albumArtistLine(album);
  const artistId = (album.AlbumArtists?.[0] ?? album.ArtistItems?.[0])?.Id;

  return (
    <View style={styles.page}>
      <FlashList
        data={rows}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom }}
        ListHeaderComponent={
          <MusicDetailHero
            kind='album'
            eyebrow={[t("adafin.search.kind_album"), album.ProductionYear]
              .filter(Boolean)
              .join(" · ")}
            title={album.Name ?? ""}
            onTitleLayout={onTitleLayout}
            artist={artist}
            onArtistPress={
              artistId
                ? () =>
                    router.push({
                      pathname: "/music/artist/[artistId]",
                      params: { artistId },
                    })
                : undefined
            }
            meta={[
              t("music.song_count", { count: tracks.length }),
              totalRuntime(t, tracks),
            ]
              .filter(Boolean)
              .join(" · ")}
            uri={imageUrl}
            actions={
              <MusicPlayActions
                tracks={tracks}
                isDownloaded={isPermanentlyDownloaded}
              />
            }
          />
        }
        getItemType={(row) => row.type}
        renderItem={({ item: row }) => {
          if (row.type === "disc") {
            return (
              <SectionHeader title={t("music.disc", { number: row.disc })} />
            );
          }
          const by = artistLine(row.track);
          return (
            <MusicTrackItem
              track={row.track}
              index={row.number}
              queue={tracks}
              showArtwork={false}
              // The album's own artist stands above; only a guest is news.
              detail={by === artist ? null : by}
              onOptionsPress={onTrackOptionsPress}
            />
          );
        }}
        keyExtractor={(row) => row.key}
      />
      {renderSheets()}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
