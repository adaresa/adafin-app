import { FlashList } from "@shopify/flash-list";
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
import { MusicTrackItem } from "@/features/music/MusicTrackItem";
import {
  albumRows,
  artistLine,
  totalRuntime,
} from "@/features/music/trackList";
import { useMusicBottomPadding } from "@/features/music/useMusicBottomPadding";
import { useMusicHeader } from "@/features/music/useMusicHeader";
import { useTrackSheets } from "@/features/music/useTrackSheets";
import { useLeaveWhenGone } from "@/hooks/useLeaveWhenGone";
import { keptCoverUri } from "@/providers/AudioStorage/covers";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { songsOfTitle, songTitles } from "./model";
import { useKeptSongs } from "./songs";

/** The songs of an album that are on the phone, from what was kept with them: no server needed. */
export function DownloadedAlbumScreen() {
  const { titleId } = useLocalSearchParams<{ titleId: string }>();
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const coverSize = useDetailCoverSize();
  const paddingBottom = useMusicBottomPadding();
  const { onTrackOptionsPress, renderSheets } = useTrackSheets();
  const kept = useKeptSongs();
  const album = useMemo(
    () => songTitles(kept).find((title) => title.titleId === titleId),
    [kept, titleId],
  );
  const tracks = useMemo(() => songsOfTitle(kept, titleId), [kept, titleId]);
  const rows = useMemo(() => albumRows(tracks), [tracks]);
  const { onScroll, onTitleLayout } = useMusicHeader(album?.title);
  useLeaveWhenGone(!album);

  if (!album) return <View style={styles.page} />;

  const uri =
    keptCoverUri(titleId) ??
    getItemImageUrl(api, album.item, "album", {
      width: coverSize,
      height: coverSize,
    });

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
            eyebrow={[t("adafin.media.downloaded"), album.item?.ProductionYear]
              .filter(Boolean)
              .join(" · ")}
            title={album.title}
            onTitleLayout={onTitleLayout}
            artist={album.artist}
            meta={[
              t("music.song_count", { count: tracks.length }),
              totalRuntime(t, tracks),
            ]
              .filter(Boolean)
              .join(" · ")}
            uri={uri}
            actions={<MusicPlayActions tracks={tracks} />}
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
              detail={by === album.artist ? null : by}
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
