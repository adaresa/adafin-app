import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";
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
import { PlaylistOptionsSheet } from "@/features/music/PlaylistOptionsSheet";
import { mosaicCovers, totalRuntime } from "@/features/music/trackList";
import { useMusicBottomPadding } from "@/features/music/useMusicBottomPadding";
import { useMusicHeader } from "@/features/music/useMusicHeader";
import { useTrackSheets } from "@/features/music/useTrackSheets";
import { useRemoveFromPlaylist } from "@/hooks/usePlaylistMutations";
import { getLocalPath } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

const hasLocalCopy = (itemId: string | undefined) => !!getLocalPath(itemId);

export default function PlaylistDetailScreen() {
  const { playlistId } = useLocalSearchParams<{ playlistId: string }>();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const coverSize = useDetailCoverSize();
  const paddingBottom = useMusicBottomPadding();
  const { selectedTrack, onTrackOptionsPress, renderSheets } = useTrackSheets();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const openOptions = useCallback(() => setOptionsOpen(true), []);

  const removeFromPlaylist = useRemoveFromPlaylist();

  const handleRemoveFromPlaylist = useCallback(() => {
    if (selectedTrack?.Id && playlistId) {
      removeFromPlaylist.mutate({
        playlistId,
        entryIds: [selectedTrack.PlaylistItemId ?? selectedTrack.Id],
      });
    }
  }, [selectedTrack, playlistId, removeFromPlaylist]);

  const playlistQuery = useQuery({
    queryKey: ["music-playlist", playlistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItem({
        userId: user?.Id,
        itemId: playlistId!,
      });
      return response.data;
    },
    enabled: !!api && !!user?.Id && !!playlistId,
  });

  const tracksQuery = useQuery({
    queryKey: ["music-playlist-tracks", playlistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: playlistId,
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!playlistId,
  });

  const playlist = playlistQuery.data;
  const { onScroll, onTitleLayout } = useMusicHeader(
    playlist?.Name,
    openOptions,
  );
  const tracks = tracksQuery.data;
  const imageUrl = useMemo(
    () => getItemImageUrl(api, playlist, "primary", { width: coverSize }),
    [api, playlist, coverSize],
  );
  const mosaic = useMemo(
    () => mosaicCovers(api, tracks, coverSize / 2),
    [api, tracks, coverSize],
  );

  const failed = !playlist
    ? !playlistQuery.isPending || playlistQuery.isError
    : !tracks && tracksQuery.isError;
  if (failed) {
    return (
      <MusicLoadFailed
        onRetry={() => {
          void playlistQuery.refetch();
          void tracksQuery.refetch();
        }}
      />
    );
  }
  if (!playlist || !tracks) return <MusicDetailSkeleton />;

  return (
    <View style={styles.page}>
      <FlashList
        data={tracks}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom }}
        ListHeaderComponent={
          <MusicDetailHero
            kind='playlist'
            eyebrow={t("adafin.search.kind_playlist")}
            title={playlist.Name ?? ""}
            onTitleLayout={onTitleLayout}
            // An empty one says so below.
            meta={
              tracks.length > 0
                ? [
                    t("music.song_count", { count: tracks.length }),
                    totalRuntime(t, tracks),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : ""
            }
            uri={imageUrl}
            mosaic={mosaic}
            actions={
              tracks.length > 0 ? (
                <MusicPlayActions tracks={tracks} isDownloaded={hasLocalCopy} />
              ) : null
            }
          />
        }
        ListEmptyComponent={
          <EmptyState
            title={t("music.playlist_empty")}
            message={t("music.playlist_empty_message")}
          />
        }
        renderItem={({ item }) => (
          <MusicTrackItem
            track={item}
            queue={tracks}
            onOptionsPress={onTrackOptionsPress}
          />
        )}
        // A song can be in a playlist twice.
        keyExtractor={(item, index) =>
          item.PlaylistItemId ?? `${item.Id}-${index}`
        }
      />
      {renderSheets({
        playlistId,
        onRemoveFromPlaylist: handleRemoveFromPlaylist,
      })}
      <PlaylistOptionsSheet
        open={optionsOpen}
        setOpen={setOptionsOpen}
        playlist={playlist}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
