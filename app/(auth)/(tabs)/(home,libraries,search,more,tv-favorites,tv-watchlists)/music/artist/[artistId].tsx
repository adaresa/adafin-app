import { Ionicons } from "@expo/vector-icons";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useAtom } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import {
  MusicArtwork,
  MusicScreenLoader,
  MusicSection,
  useMusicDetailHeader,
  useTrackSheets,
} from "@/components/music/MusicDetail";
import { tide } from "@/design/colors";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { squareArtworkSide } from "@/utils/artworkSize";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

export default function ArtistDetailScreen() {
  const { artistId } = useLocalSearchParams<{ artistId: string }>();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { playQueue } = useMusicPlayer();
  const windowSize = useWindowDimensions();
  // The square follows the window's short side, see utils/artworkSize.ts.
  const artworkSize = squareArtworkSide(windowSize, { ratio: 0.4 });
  const { onTrackOptionsPress, renderSheets } = useTrackSheets();

  const { data: artist, isLoading: loadingArtist } = useQuery({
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

  const { data: albums, isLoading: loadingAlbums } = useQuery({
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

  const { data: topTracks, isLoading: loadingTracks } = useQuery({
    queryKey: ["music-artist-top-tracks", artistId, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        artistIds: [artistId!],
        includeItemTypes: ["Audio"],
        sortBy: ["PlayCount"],
        sortOrder: ["Descending"],
        limit: 10,
        recursive: true,
        filters: ["IsPlayed"],
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!artistId,
  });

  useMusicDetailHeader(artist?.Name ?? "");

  const imageUrl = useMemo(
    () => getItemImageUrl(api, artist, "primary", { width: artworkSize }),
    [api, artist, artworkSize],
  );

  const handlePlayAllTracks = useCallback(() => {
    if (topTracks && topTracks.length > 0) {
      playQueue(topTracks, 0);
    }
  }, [playQueue, topTracks]);

  const isLoading = loadingArtist || loadingAlbums || loadingTracks;

  // Only show loading if we have no cached data to display
  if (isLoading && !artist) {
    return <MusicScreenLoader />;
  }

  if (!artist) {
    return (
      <View className='flex-1 justify-center items-center bg-black'>
        <Text className='text-neutral-500'>{t("music.artist_not_found")}</Text>
      </View>
    );
  }

  const sections = [];

  if (topTracks && topTracks.length > 0) {
    sections.push({
      id: "top-tracks",
      title: t("music.top_tracks"),
      type: "tracks" as const,
      data: topTracks,
    });
  }

  if (albums && albums.length > 0) {
    sections.push({
      id: "albums",
      title: t("music.tabs.albums"),
      type: "albums" as const,
      data: albums,
    });
  }

  return (
    <FlashList
      data={sections}
      contentContainerStyle={{
        paddingBottom: insets.bottom + 100,
      }}
      ListHeaderComponent={
        <View
          className='items-center px-4 pb-6 bg-black'
          style={{ paddingTop: insets.top + 50 }}
        >
          <MusicArtwork
            size={artworkSize}
            round
            imageUrl={imageUrl}
            icon='person'
          />
          <Text className='text-white text-2xl font-bold mt-4 text-center'>
            {artist.Name}
          </Text>
          <Text className='text-neutral-500 text-sm mt-1'>
            {albums?.length || 0} {t("music.tabs.albums").toLowerCase()}
          </Text>
          {topTracks && topTracks.length > 0 && (
            <TouchableOpacity
              onPress={handlePlayAllTracks}
              className='flex flex-row items-center bg-purple-600 px-6 py-3 rounded-full mt-4'
            >
              <Ionicons name='play' size={20} color={tide.onAccent} />
              <Text className='text-on-accent font-medium ml-2'>
                {t("music.play_top_tracks")}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      }
      renderItem={({ item: section }) => (
        <MusicSection {...section} onTrackOptionsPress={onTrackOptionsPress} />
      )}
      keyExtractor={(item) => item.id}
      ListFooterComponent={renderSheets()}
    />
  );
}
