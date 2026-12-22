import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { musicTitleId } from "@/features/downloads/model";
import { keptCoverUri } from "@/providers/AudioStorage/covers";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

/** A song's square cover: the one kept with a download, which is there offline, or the server's. */
export const musicCover = (
  api: Api | null | undefined,
  track: BaseItemDto | null | undefined,
  size: number,
): string | null => {
  const titleId = track && musicTitleId(track);
  return (
    (titleId && keptCoverUri(titleId)) ||
    getItemImageUrl(api, track, "album", { width: size, height: size })
  );
};
