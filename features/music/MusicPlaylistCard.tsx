import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MUSIC_ROW_ARTWORK } from "@/constants/Music";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import useRouter from "@/hooks/useAppRouter";
import { getLocalPath } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicRow } from "./MusicRow";
import { mosaicCovers } from "./trackList";

export const MusicPlaylistCard = memo(function MusicPlaylistCard({
  playlist,
}: {
  playlist: BaseItemDto;
}) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const router = useRouter();
  const { t } = useTranslation();

  const imageUrl = useMemo(
    () =>
      getItemImageUrl(api, playlist, "primary", { width: MUSIC_ROW_ARTWORK }),
    [api, playlist],
  );

  const { data: tracks } = useQuery({
    queryKey: ["playlist-tracks-status", playlist.Id, user?.Id],
    queryFn: async () => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        parentId: playlist.Id,
        fields: ["MediaSources"],
      });
      return response.data.Items || [];
    },
    enabled: !!api && !!user?.Id && !!playlist.Id,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const mosaic = useMemo(
    () => mosaicCovers(api, tracks, MUSIC_ROW_ARTWORK / 2),
    [api, tracks],
  );

  const total = tracks?.length ?? playlist.ChildCount ?? 0;
  const downloaded =
    tracks?.filter((track) => !!getLocalPath(track.Id)).length ?? 0;
  const complete = total > 0 && downloaded === total;
  const detail = [
    t("music.song_count", { count: total }),
    complete
      ? t("music.track_options.downloaded")
      : downloaded > 0
        ? t("music.songs_downloaded", { downloaded })
        : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <MusicRow
      title={playlist.Name ?? ""}
      detail={detail}
      kind='playlist'
      uri={imageUrl}
      mosaic={mosaic}
      trailing={
        complete ? (
          <TideIcon name='downloaded' size={18} color={tide.text2} />
        ) : undefined
      }
      onPress={() =>
        router.push({
          pathname: "/music/playlist/[playlistId]",
          params: { playlistId: playlist.Id! },
        })
      }
    />
  );
});
