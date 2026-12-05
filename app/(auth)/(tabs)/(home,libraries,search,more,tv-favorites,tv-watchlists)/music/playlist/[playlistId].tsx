import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtom } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import {
  MusicArtwork,
  MusicPlayActions,
  MusicScreenLoader,
  useMusicDetailHeader,
  useTrackSheets,
} from "@/components/music/MusicDetail";
import { MusicTrackItem } from "@/features/music/MusicTrackItem";
import { PlaylistOptionsSheet } from "@/features/music/PlaylistOptionsSheet";
import { useRemoveFromPlaylist } from "@/hooks/usePlaylistMutations";
import { getLocalPath } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { runtimeTicksToMinutes } from "@/utils/time";

const ARTWORK_SIZE = 120;

const hasLocalCopy = (itemId: string | undefined) => !!getLocalPath(itemId);

export default function PlaylistDetailScreen() {
  const { playlistId } = useLocalSearchParams<{ playlistId: string }>();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { selectedTrack, onTrackOptionsPress, renderSheets } = useTrackSheets();
  const [playlistOptionsOpen, setPlaylistOptionsOpen] = useState(false);

  const removeFromPlaylist = useRemoveFromPlaylist();

  const handleRemoveFromPlaylist = useCallback(() => {
    if (selectedTrack?.Id && playlistId) {
      removeFromPlaylist.mutate({
        playlistId,
        entryIds: [selectedTrack.PlaylistItemId ?? selectedTrack.Id],
      });
    }
  }, [selectedTrack, playlistId, removeFromPlaylist]);

  const { data: playlist, isLoading: loadingPlaylist } = useQuery({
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

  const { data: tracks, isLoading: loadingTracks } = useQuery({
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

  useMusicDetailHeader(playlist?.Name ?? "", setPlaylistOptionsOpen);

  const imageUrl = useMemo(
    () => getItemImageUrl(api, playlist, "primary", { width: ARTWORK_SIZE }),
    [api, playlist],
  );

  const totalDuration = useMemo(() => {
    if (!tracks) return "";
    const totalTicks = tracks.reduce(
      (acc, track) => acc + (track.RunTimeTicks || 0),
      0,
    );
    return runtimeTicksToMinutes(totalTicks);
  }, [tracks]);

  const isLoading = loadingPlaylist || loadingTracks;

  // Only show loading if we have no cached data to display
  if (isLoading && !playlist) {
    return <MusicScreenLoader />;
  }

  if (!playlist) {
    return (
      <View className='flex-1 justify-center items-center bg-black'>
        <Text className='text-neutral-500'>
          {t("music.playlist_not_found")}
        </Text>
      </View>
    );
  }

  return (
    <FlashList
      data={tracks || []}
      contentContainerStyle={{
        paddingBottom: insets.bottom + 100,
      }}
      ListHeaderComponent={
        <View
          className='items-center px-4 pb-6 bg-black'
          style={{ paddingTop: insets.top + 50 }}
        >
          <MusicArtwork size={ARTWORK_SIZE} imageUrl={imageUrl} icon='list' />
          <Text className='text-white text-xl font-bold mt-4 text-center'>
            {playlist.Name}
          </Text>
          <Text className='text-neutral-500 text-sm mt-1'>
            {tracks?.length} tracks • {totalDuration}
          </Text>
          <MusicPlayActions tracks={tracks} isDownloaded={hasLocalCopy} />
        </View>
      }
      renderItem={({ item, index }) => (
        <MusicTrackItem
          track={item}
          index={index + 1}
          queue={tracks}
          onOptionsPress={onTrackOptionsPress}
        />
      )}
      keyExtractor={(item) => item.Id!}
      ListFooterComponent={
        <>
          {renderSheets({
            playlistId,
            onRemoveFromPlaylist: handleRemoveFromPlaylist,
          })}
          <PlaylistOptionsSheet
            open={playlistOptionsOpen}
            setOpen={setPlaylistOptionsOpen}
            playlist={playlist}
          />
        </>
      }
    />
  );
}
