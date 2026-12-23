import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getSeriesPlaybackTarget } from "@/utils/seriesPlaybackTarget";
import { showPlayTarget } from "./seasons";

// Next Up, under the Next up row's key: the episode after the last one
// watched, which the first unwatched is not once a season is skipped.
export function useShowPlayTarget(
  item: BaseItemDto,
  allEpisodes: BaseItemDto[] | undefined,
  offline: boolean,
) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const nextUp = useQuery({
    queryKey: ["nextUp", item.Id],
    queryFn: async () => {
      if (!api || !item.Id) return null;
      return (
        await getShowApi(api).getNextUp({
          userId: user?.Id,
          seriesId: item.Id,
          fields: ["MediaSourceCount"],
          limit: 10,
        })
      ).data.Items;
    },
    enabled: !offline && !!api && !!item.Id && !!user?.Id,
    staleTime: 0,
  });
  const nextUpId = offline ? undefined : nextUp.data?.[0]?.Id;
  const target = useMemo(
    () => showPlayTarget(allEpisodes ?? [], nextUpId, getSeriesPlaybackTarget),
    [allEpisodes, nextUpId],
  );
  return {
    target,
    /** Whether `target` is known: the show's episodes and its Next Up are in. */
    settled: allEpisodes !== undefined && (offline || !nextUp.isPending),
  };
}
