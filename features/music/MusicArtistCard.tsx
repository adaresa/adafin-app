import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useMemo } from "react";
import { MUSIC_ROW_ARTWORK } from "@/constants/Music";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicRow } from "./MusicRow";

export const MusicArtistCard = memo(function MusicArtistCard({
  artist,
}: {
  artist: BaseItemDto;
}) {
  const api = useAtomValue(apiAtom);
  const router = useRouter();
  const imageUrl = useMemo(
    () => getItemImageUrl(api, artist, "primary", { width: MUSIC_ROW_ARTWORK }),
    [api, artist],
  );
  return (
    <MusicRow
      title={artist.Name ?? ""}
      kind='artist'
      uri={imageUrl}
      onPress={() =>
        router.push({
          pathname: "/music/artist/[artistId]",
          params: { artistId: artist.Id! },
        })
      }
    />
  );
});
