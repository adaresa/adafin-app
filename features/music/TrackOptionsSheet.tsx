import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { MUSIC_ROW_ARTWORK } from "@/constants/Music";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { useFavorite } from "@/hooks/useFavorite";
import { deleteTrack, downloadTrack, isCached } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicArtwork } from "./MusicArtwork";
import { MusicSheet, SheetAction, SheetDivider } from "./MusicSheet";
import { artistLine } from "./trackList";
import { useTrackStorage } from "./useTrackStorage";

/** One sheet has to be gone before the next can come up. */
const NEXT_SHEET_DELAY_MS = 300;

interface Props {
  open: boolean;
  setOpen: (open: boolean) => void;
  track: BaseItemDto | null;
  onAddToPlaylist: () => void;
  playlistId?: string;
  onRemoveFromPlaylist?: () => void;
  /** Now playing only: ends playback and empties the queue. */
  onStop?: () => void;
  /** Now playing only: how the song is stored and sent, for who wants to know. */
  fileDetails?: string;
  /** Opens the artist or album in place of a push: Now playing leaves first, or the page would open under it. */
  onNavigate?: (href: Href) => void;
}

/** What can be done with a song. */
export function TrackOptionsSheet({ open, setOpen, track, ...props }: Props) {
  if (!track) return null;
  return (
    <MusicSheet open={open} setOpen={setOpen}>
      <TrackOptions track={track} close={() => setOpen(false)} {...props} />
    </MusicSheet>
  );
}

function TrackOptions({
  track,
  close,
  onAddToPlaylist,
  playlistId,
  onRemoveFromPlaylist,
  onStop,
  fileDetails,
  onNavigate,
}: Omit<Props, "open" | "setOpen" | "track"> & {
  track: BaseItemDto;
  close: () => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const router = useRouter();
  const { playNext, addToQueue } = useMusicPlayer();
  const { isFavorite, toggleFavorite } = useFavorite(track);
  const storage = useTrackStorage(track.Id);
  const [preparing, setPreparing] = useState(false);
  const downloading = preparing || storage === "downloading";
  const kept = storage === "downloaded";

  const imageUrl = useMemo(
    () =>
      getItemImageUrl(api, track, "album", {
        width: MUSIC_ROW_ARTWORK,
        height: MUSIC_ROW_ARTWORK,
      }),
    [api, track],
  );

  const download = useCallback(async () => {
    if (!track.Id || !api || !user?.Id) return;
    setPreparing(true);
    try {
      const result = await getAudioStreamUrl(api, user.Id, track.Id);
      if (result?.url && !result.isTranscoding) {
        await downloadTrack(track.Id, result.url, {
          permanent: true,
          container: result.mediaSource?.Container || undefined,
          item: track,
          headers: getJellyfinHeadersForUrl(result.url, api?.basePath),
        });
      }
    } catch {
      // The row goes back to Download.
    }
    setPreparing(false);
    close();
  }, [track.Id, api, user?.Id, close]);

  const then = (action: () => void) => () => {
    action();
    close();
  };
  const leaveFor = (href: Href) => () => {
    close();
    (onNavigate ?? router.push)(href);
  };

  const artistId = track.ArtistItems?.[0]?.Id;
  const albumId = track.AlbumId || track.ParentId;
  const artist = artistLine(track);

  return (
    <>
      <View style={styles.header} accessible accessibilityRole='header'>
        <MusicArtwork size={MUSIC_ROW_ARTWORK} kind='track' uri={imageUrl} />
        <View style={styles.names}>
          <TideText variant='barTitle' numberOfLines={2}>
            {track.Name}
          </TideText>
          {artist ? (
            <TideText
              variant='secondary'
              color='text2'
              numberOfLines={1}
              style={styles.artist}
            >
              {artist}
            </TideText>
          ) : null}
        </View>
      </View>

      <SheetAction
        icon='playNext'
        label={t("music.track_options.play_next")}
        onPress={then(() => playNext(track))}
      />
      <SheetAction
        icon='addToQueue'
        label={t("music.track_options.add_to_queue")}
        onPress={then(() => addToQueue(track))}
      />
      <SheetDivider />
      <SheetAction
        icon={isFavorite ? "favoriteFilled" : "favorite"}
        active={isFavorite}
        label={
          isFavorite
            ? t("music.track_options.remove_from_favorites")
            : t("music.track_options.add_to_favorites")
        }
        onPress={then(toggleFavorite)}
      />
      <SheetAction
        icon='addToPlaylist'
        label={t("music.track_options.add_to_playlist")}
        onPress={() => {
          close();
          setTimeout(onAddToPlaylist, NEXT_SHEET_DELAY_MS);
        }}
      />
      {kept ? null : (
        <SheetAction
          icon='download'
          busy={downloading}
          label={
            downloading
              ? t("music.track_options.downloading")
              : t("music.track_options.download")
          }
          onPress={download}
        />
      )}
      {artistId || albumId ? <SheetDivider /> : null}
      {artistId ? (
        <SheetAction
          icon='person'
          label={t("music.track_options.go_to_artist")}
          onPress={leaveFor({
            pathname: "/music/artist/[artistId]",
            params: { artistId },
          })}
        />
      ) : null}
      {albumId ? (
        <SheetAction
          icon='album'
          label={t("music.track_options.go_to_album")}
          onPress={leaveFor({
            pathname: "/music/album/[albumId]",
            params: { albumId },
          })}
        />
      ) : null}
      {onStop ? (
        <SheetAction
          icon='stop'
          label={t("music.track_options.stop")}
          onPress={then(onStop)}
        />
      ) : null}
      <Removals
        track={track}
        kept={kept}
        onRemoveFromPlaylist={playlistId ? onRemoveFromPlaylist : undefined}
        close={close}
      />
      {fileDetails ? (
        <TideText variant='caption' color='text3' tabular style={styles.file}>
          {fileDetails}
        </TideText>
      ) : null}
    </>
  );
}

/** What takes something away, last and in red. */
function Removals({
  track,
  kept,
  onRemoveFromPlaylist,
  close,
}: {
  track: BaseItemDto;
  kept: boolean;
  onRemoveFromPlaylist?: () => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const cached = !kept && isCached(track.Id);
  if (!onRemoveFromPlaylist && !kept && !cached) return null;
  return (
    <>
      <SheetDivider />
      {onRemoveFromPlaylist ? (
        <SheetAction
          icon='close'
          danger
          label={t("music.track_options.remove_from_playlist")}
          onPress={() => {
            onRemoveFromPlaylist();
            close();
          }}
        />
      ) : null}
      {kept || cached ? (
        <SheetAction
          icon='trash'
          danger
          label={
            kept
              ? t("music.track_options.delete_download")
              : t("music.track_options.delete_cache")
          }
          onPress={() => {
            if (track.Id) void deleteTrack(track.Id);
            close();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 4,
    paddingBottom: 14,
  },
  names: { flex: 1, minWidth: 0 },
  artist: { marginTop: 3 },
  file: { paddingHorizontal: layout.screenMargin, paddingTop: 12 },
});
