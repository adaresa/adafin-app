import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useNavigation } from "expo-router";
import type { TFunction } from "i18next";
import { useAtom } from "jotai";
import type { ComponentProps } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  TouchableOpacity,
  View,
} from "react-native";
import {
  HeaderButton,
  HeaderButtonGroup,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { HorizontalScroll } from "@/components/common/HorizontalScroll";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { tide } from "@/design/colors";
import { useCastOffered } from "@/features/casting/useCastOffered";
import { ArtworkImage } from "@/features/music/ArtworkImage";
import { CreatePlaylistModal } from "@/features/music/CreatePlaylistModal";
import { MusicAlbumCard } from "@/features/music/MusicAlbumCard";
import { MusicTrackItem } from "@/features/music/MusicTrackItem";
import { PlaylistPickerSheet } from "@/features/music/PlaylistPickerSheet";
import { TrackOptionsSheet } from "@/features/music/TrackOptionsSheet";
import { downloadTrack } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";

// Cast is off on TV.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

export const MusicScreenLoader = () => (
  <View className='flex-1 justify-center items-center bg-black'>
    <Loader />
  </View>
);

/** What a library tab shows while it can't query yet, or null once it can. */
export function musicLibraryGate(
  ready: boolean,
  libraryId: string | undefined,
  t: TFunction,
) {
  if (!ready) return <MusicScreenLoader />;
  if (!libraryId) {
    return (
      <View className='flex-1 justify-center items-center bg-black px-6'>
        <Text className='text-neutral-500 text-center'>
          {t("music.missing_library_id")}
        </Text>
      </View>
    );
  }
  return null;
}

/** Transparent header with the Cast button, and an options button when `setOptionsOpen` is given. */
export function useMusicDetailHeader(
  title: string,
  setOptionsOpen?: (open: boolean) => void,
) {
  const navigation = useNavigation();
  const castOffered = useCastOffered();
  useEffect(() => {
    navigation.setOptions({
      title,
      headerTransparent: true,
      headerStyle: { backgroundColor: "transparent" },
      headerShadowVisible: false,
      headerRight:
        // With no button, no group: iOS draws a pill around an empty one.
        castOffered || setOptionsOpen
          ? () => (
              <HeaderButtonGroup>
                {Chromecast && castOffered && <Chromecast.Chromecast />}
                {setOptionsOpen && (
                  <HeaderButton onPress={() => setOptionsOpen(true)}>
                    <HeaderIcon name='more' />
                  </HeaderButton>
                )}
              </HeaderButtonGroup>
            )
          : undefined,
    });
  }, [title, navigation, setOptionsOpen, castOffered]);
}

/** The track options, playlist picker and new playlist sheets a track row opens. */
export function useTrackSheets() {
  const [selectedTrack, setSelectedTrack] = useState<BaseItemDto | null>(null);
  const [trackOptionsOpen, setTrackOptionsOpen] = useState(false);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);

  const onTrackOptionsPress = useCallback((track: BaseItemDto) => {
    setSelectedTrack(track);
    setTrackOptionsOpen(true);
  }, []);

  const handleAddToPlaylist = useCallback(() => {
    setPlaylistPickerOpen(true);
  }, []);

  const handleCreateNewPlaylist = useCallback(() => {
    setCreatePlaylistOpen(true);
  }, []);

  const renderSheets = (
    playlistProps?: Pick<
      ComponentProps<typeof TrackOptionsSheet>,
      "playlistId" | "onRemoveFromPlaylist"
    >,
  ) => (
    <>
      <TrackOptionsSheet
        open={trackOptionsOpen}
        setOpen={setTrackOptionsOpen}
        track={selectedTrack}
        onAddToPlaylist={handleAddToPlaylist}
        {...playlistProps}
      />
      <PlaylistPickerSheet
        open={playlistPickerOpen}
        setOpen={setPlaylistPickerOpen}
        trackToAdd={selectedTrack}
        onCreateNew={handleCreateNewPlaylist}
      />
      <CreatePlaylistModal
        open={createPlaylistOpen}
        setOpen={setCreatePlaylistOpen}
        initialTrackId={selectedTrack?.Id}
      />
    </>
  );

  return { selectedTrack, onTrackOptionsPress, renderSheets };
}

export const MusicArtwork: React.FC<{
  size: number;
  round?: boolean;
  imageUrl: string | null | undefined;
  icon: ComponentProps<typeof Ionicons>["name"];
}> = ({ size, round, imageUrl, icon }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: round ? size / 2 : 8,
      overflow: "hidden",
      backgroundColor: "#1a1a1a",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 8,
    }}
  >
    {imageUrl ? (
      <ArtworkImage
        source={{ uri: imageUrl }}
        style={{ width: "100%", height: "100%" }}
        contentFit='cover'
        cachePolicy='memory-disk'
      />
    ) : (
      <View className='flex-1 items-center justify-center bg-neutral-800'>
        <Ionicons name={icon} size={60} color='#666' />
      </View>
    )}
  </View>
);

/** Play, shuffle and download-all for a track list. `isDownloaded` must be stable. */
export const MusicPlayActions: React.FC<{
  tracks: BaseItemDto[] | undefined;
  isDownloaded: (itemId: string | undefined) => boolean;
}> = ({ tracks, isDownloaded }) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const { t } = useTranslation();
  const { playQueue } = useMusicPlayer();
  const [isDownloading, setIsDownloading] = useState(false);

  const handlePlayAll = useCallback(() => {
    if (tracks && tracks.length > 0) {
      playQueue(tracks, 0);
    }
  }, [playQueue, tracks]);

  const handleShuffle = useCallback(() => {
    if (tracks && tracks.length > 0) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playQueue(shuffled, 0);
    }
  }, [playQueue, tracks]);

  const allTracksDownloaded = useMemo(() => {
    if (!tracks || tracks.length === 0) return false;
    return tracks.every((track) => isDownloaded(track.Id));
  }, [tracks, isDownloaded]);

  const handleDownloadAll = useCallback(async () => {
    if (!tracks || !api || !user?.Id || isDownloading) return;

    setIsDownloading(true);
    try {
      for (const track of tracks) {
        if (!track.Id || isDownloaded(track.Id)) continue;
        const result = await getAudioStreamUrl(api, user.Id, track.Id);
        if (result?.url && !result.isTranscoding) {
          await downloadTrack(track.Id, result.url, {
            permanent: true,
            container: result.mediaSource?.Container || undefined,
            headers: getJellyfinHeadersForUrl(result.url, api?.basePath),
          });
        }
      }
    } catch {
      // Silent fail
    }
    setIsDownloading(false);
  }, [tracks, api, user?.Id, isDownloading, isDownloaded]);

  return (
    <View className='flex flex-row mt-4 items-center'>
      <TouchableOpacity
        onPress={handlePlayAll}
        className='flex flex-row items-center bg-purple-600 px-6 py-3 rounded-full mr-3'
      >
        <Ionicons name='play' size={20} color={tide.onAccent} />
        <Text className='text-on-accent font-medium ml-2'>
          {t("music.play")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleShuffle}
        className='flex flex-row items-center bg-neutral-800 px-6 py-3 rounded-full mr-3'
      >
        <Ionicons name='shuffle' size={20} color='white' />
        <Text className='text-white font-medium ml-2'>
          {t("music.shuffle")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleDownloadAll}
        disabled={allTracksDownloaded || isDownloading}
        className='flex items-center justify-center bg-neutral-800 p-3 rounded-full'
      >
        {isDownloading ? (
          <ActivityIndicator size={20} color='white' />
        ) : (
          <Ionicons
            name={allTracksDownloaded ? "checkmark-circle" : "download-outline"}
            size={20}
            color={allTracksDownloaded ? "#22c55e" : "white"}
          />
        )}
      </TouchableOpacity>
    </View>
  );
};

/** A titled row of albums, or the first five of a track list. */
export const MusicSection: React.FC<{
  title: string;
  type: "albums" | "tracks";
  data: BaseItemDto[];
  onTrackOptionsPress: (track: BaseItemDto) => void;
}> = ({ title, type, data, onTrackOptionsPress }) => (
  <View className='mb-6'>
    <Text className='text-lg font-bold px-4 mb-3'>{title}</Text>
    {type === "albums" ? (
      <HorizontalScroll
        data={data}
        height={178}
        keyExtractor={(item) => item.Id!}
        renderItem={(item) => <MusicAlbumCard album={item} />}
      />
    ) : (
      data
        .slice(0, 5)
        .map((track, index) => (
          <MusicTrackItem
            key={track.Id}
            track={track}
            index={index + 1}
            queue={data}
            onOptionsPress={onTrackOptionsPress}
          />
        ))
    )}
  </View>
);
