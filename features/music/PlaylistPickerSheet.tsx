import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { MUSIC_ROW_ARTWORK } from "@/constants/Music";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { SheetHeader } from "@/design/components/SheetHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout, radii } from "@/design/space";
import { useAddToPlaylist } from "@/hooks/usePlaylistMutations";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicField } from "./MusicField";
import { MusicRow } from "./MusicRow";
import { MusicSheet } from "./MusicSheet";

/** A longer list than this gets a search field. */
const SEARCH_FROM = 10;
/** One sheet has to be gone before the next can come up. */
const NEXT_SHEET_DELAY_MS = 300;

interface Props {
  open: boolean;
  setOpen: (open: boolean) => void;
  trackToAdd: BaseItemDto | null;
  onCreateNew: () => void;
}

export function PlaylistPickerSheet({
  open,
  setOpen,
  trackToAdd,
  onCreateNew,
}: Props) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const addToPlaylist = useAddToPlaylist();
  const [search, setSearch] = useState("");

  const { data: playlists, isLoading } = useQuery({
    queryKey: ["music-playlists-picker", user?.Id],
    queryFn: async () => {
      if (!api || !user?.Id) return [];

      const response = await getLibraryApi(api).getItems({
        userId: user.Id,
        includeItemTypes: ["Playlist"],
        sortBy: ["SortName"],
        sortOrder: ["Ascending"],
        recursive: true,
        mediaTypes: ["Audio"],
      });

      return response.data.Items || [];
    },
    enabled: Boolean(api && user?.Id && open),
  });

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (playlists ?? []).filter((playlist) =>
      playlist.Name?.toLowerCase().includes(query),
    );
  }, [playlists, search]);

  const add = async (playlist: BaseItemDto) => {
    if (!trackToAdd?.Id || !playlist.Id) return;
    try {
      await addToPlaylist.mutateAsync({
        playlistId: playlist.Id,
        trackIds: [trackToAdd.Id],
        playlistName: playlist.Name || undefined,
      });
      setOpen(false);
    } catch {
      // The mutation says what went wrong; the list stays for another try.
    }
  };

  const createNew = () => {
    setOpen(false);
    setTimeout(onCreateNew, NEXT_SHEET_DELAY_MS);
  };

  return (
    <MusicSheet open={open} setOpen={setOpen}>
      <SheetHeader
        title={t("music.track_options.add_to_playlist")}
        onClose={() => setOpen(false)}
      />
      {(playlists?.length ?? 0) > SEARCH_FROM ? (
        <View style={styles.search}>
          <MusicField
            placeholder={t("music.playlists.search_playlists")}
            value={search}
            onChangeText={setSearch}
          />
        </View>
      ) : null}
      <PressableScale
        onPress={createNew}
        highlight={tide.surface2}
        accessibilityRole='button'
        accessibilityLabel={t("music.playlists.new_playlist")}
        style={styles.create}
      >
        <View style={styles.plus}>
          <TideIcon name='add' size={24} color={tide.text} />
        </View>
        <TideText variant='rowTitle'>
          {t("music.playlists.new_playlist")}
        </TideText>
      </PressableScale>
      {isLoading ? (
        <ActivityIndicator style={styles.spinner} color={tide.text2} />
      ) : search && shown.length === 0 ? (
        <TideText variant='bodySmall' color='text2' style={styles.none}>
          {t("music.playlists.no_match")}
        </TideText>
      ) : (
        shown.map((playlist) => (
          <MusicRow
            key={playlist.Id}
            title={playlist.Name ?? ""}
            detail={t("music.song_count", { count: playlist.ChildCount ?? 0 })}
            kind='playlist'
            uri={getItemImageUrl(api, playlist, "primary", {
              width: MUSIC_ROW_ARTWORK,
              height: MUSIC_ROW_ARTWORK,
            })}
            trailing={
              addToPlaylist.isPending &&
              addToPlaylist.variables?.playlistId === playlist.Id ? (
                <ActivityIndicator size='small' color={tide.text2} />
              ) : (
                <View />
              )
            }
            disabled={addToPlaylist.isPending}
            onPress={() => void add(playlist)}
          />
        ))
      )}
    </MusicSheet>
  );
}

const styles = StyleSheet.create({
  search: { paddingBottom: 8 },
  create: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  plus: {
    width: MUSIC_ROW_ARTWORK,
    height: MUSIC_ROW_ARTWORK,
    borderRadius: radii.image,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  spinner: { marginVertical: 24 },
  none: { padding: layout.screenMargin, textAlign: "center" },
});
