import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

/** The other episodes of an episode's season. */
export function useTVSeasonEpisodes(item: BaseItemDto | null | undefined) {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);

  const { data: seasonEpisodes = [] } = useQuery({
    queryKey: ["episodes", item?.SeasonId],
    queryFn: async () => {
      if (!api || !user?.Id || !item?.SeriesId || !item?.SeasonId) return [];
      const res = await getShowApi(api).getEpisodes({
        seriesId: item.SeriesId,
        userId: user.Id,
        seasonId: item.SeasonId,
        enableUserData: true,
        fields: ["MediaSources", "Overview"],
      });
      return res.data.Items || [];
    },
    enabled:
      !!api &&
      !!user?.Id &&
      !!item?.SeriesId &&
      !!item?.SeasonId &&
      item?.Type === "Episode",
  });

  return seasonEpisodes;
}
