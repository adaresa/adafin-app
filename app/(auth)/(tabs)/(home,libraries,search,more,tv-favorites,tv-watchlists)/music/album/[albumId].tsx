import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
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
import { isPermanentlyDownloaded } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { squareArtworkSide } from "@/utils/artworkSize";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { runtimeTicksToMinutes } from "@/utils/time";

export default function AlbumDetailScreen() {
  const { albumId } = useLocalSearchParams<{ albumId: string }>();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const windowSize = useWindowDimensions();
  // The square follows the window's short side, see utils/artworkSize.ts.
  const artworkSize = squareArtworkSide(windowSize, { ratio: 0.5 });
  const { onTrackOptionsPress, renderSheets } = useTrackSheets();

  const { data: album, isLoading: loadingAlbum } = useQuery({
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

  const { data: tracks, isLoading: loadingTracks } = useQuery({
    queryKey: ["music-album-tracks", albumId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: albumId,
        sortBy: ["IndexNumber"],
        sortOrder: ["Ascending"],
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!albumId,
  });

  useMusicDetailHeader(album?.Name ?? "");

  const imageUrl = useMemo(
    () => getItemImageUrl(api, album, "primary", { width: artworkSize }),
    [api, album, artworkSize],
  );

  const totalDuration = useMemo(() => {
    if (!tracks) return "";
    const totalTicks = tracks.reduce(
      (acc, track) => acc + (track.RunTimeTicks || 0),
      0,
    );
    return runtimeTicksToMinutes(totalTicks);
  }, [tracks]);

  const isLoading = loadingAlbum || loadingTracks;

  // Only show loading if we have no cached data to display
  if (isLoading && !album) {
    return <MusicScreenLoader />;
  }

  if (!album) {
    return (
      <View className='flex-1 justify-center items-center bg-black'>
        <Text className='text-neutral-500'>{t("music.album_not_found")}</Text>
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
          style={{ paddingTop: insets.top + 60 }}
        >
          <MusicArtwork size={artworkSize} imageUrl={imageUrl} icon='disc' />
          <Text className='text-white text-xl font-bold mt-4 text-center'>
            {album.Name}
          </Text>
          <Text className='text-purple-400 text-base mt-1'>
            {album.AlbumArtist || album.Artists?.join(", ")}
          </Text>
          <Text className='text-neutral-500 text-sm mt-1'>
            {album.ProductionYear && `${album.ProductionYear} • `}
            {tracks?.length} tracks • {totalDuration}
          </Text>
          <MusicPlayActions
            tracks={tracks}
            isDownloaded={isPermanentlyDownloaded}
          />
        </View>
      }
      renderItem={({ item, index }) => (
        <MusicTrackItem
          track={item}
          index={index + 1}
          queue={tracks}
          showArtwork={false}
          onOptionsPress={onTrackOptionsPress}
        />
      )}
      keyExtractor={(item) => item.Id!}
      ListFooterComponent={renderSheets()}
    />
  );
}
