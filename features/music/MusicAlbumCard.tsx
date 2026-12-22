import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { MUSIC_COVER_WIDTH } from "@/constants/Music";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicTile } from "./MusicTile";
import { albumArtistLine } from "./trackList";

/** An album as its cover, on a shelf or in the albums grid. */
export const MusicAlbumCard = memo(function MusicAlbumCard({
  album,
  width = MUSIC_COVER_WIDTH,
  detail,
}: {
  album: BaseItemDto;
  width?: number;
  /** Under the name instead of the artist: the year, on the artist's own page. */
  detail?: string;
}) {
  const api = useAtomValue(apiAtom);
  const router = useRouter();
  const imageUrl = useMemo(
    () => getItemImageUrl(api, album, "primary", { width }),
    [api, album, width],
  );
  return (
    <MusicTile
      kind='album'
      width={width}
      title={album.Name ?? ""}
      detail={detail ?? albumArtistLine(album)}
      uri={imageUrl}
      onPress={() =>
        router.push({
          pathname: "/music/album/[albumId]",
          params: { albumId: album.Id! },
        })
      }
    />
  );
});
