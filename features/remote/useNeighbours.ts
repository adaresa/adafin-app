import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { apiAtom, userAtom } from "@/utils/atoms/api";

/** Whether an episode has one before and one after it; true until it is known. */
export const useNeighbours = (item: BaseItemDto, enabled: boolean) => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const { Id: itemId, SeriesId: seriesId } = item;
  const { data } = useQuery({
    queryKey: ["remoteNeighbours", itemId],
    queryFn: async () => {
      if (!api || !seriesId) return null;
      const episodes = (
        await getShowApi(api).getEpisodes({
          userId,
          seriesId,
          adjacentTo: itemId,
        })
      ).data.Items;
      // The first or the last episode can sit at either end.
      const at = episodes?.findIndex(({ Id }) => Id === itemId) ?? -1;
      if (!episodes || at < 0) return null;
      return { previous: at > 0, next: at < episodes.length - 1 };
    },
    enabled: enabled && !!api && !!itemId && !!seriesId,
  });
  return data ?? { previous: true, next: true };
};
