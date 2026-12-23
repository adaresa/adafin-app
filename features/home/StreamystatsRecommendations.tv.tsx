import type {
  BaseItemDto,
  PublicSystemInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi, getSystemApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { TVItemRow } from "@/components/tv/TVItemRow";

import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { createStreamystatsApi } from "@/utils/streamystats/api";

interface Props {
  title: string;
  type: "Movie" | "Series";
  limit?: number;
  enabled?: boolean;
  onItemFocus?: (item: BaseItemDto) => void;
}

export const StreamystatsRecommendations: React.FC<Props> = ({
  title,
  type,
  limit = 20,
  enabled = true,
  onItemFocus,
}) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();

  const streamyStatsEnabled = useMemo(() => {
    return Boolean(settings?.streamyStatsServerUrl);
  }, [settings?.streamyStatsServerUrl]);

  const { data: serverInfo } = useQuery({
    queryKey: ["jellyfin", "serverInfo"],
    queryFn: async (): Promise<PublicSystemInfo | null> => {
      if (!api) return null;
      const response = await getSystemApi(api).getPublicSystemInfo();
      return response.data;
    },
    enabled: enabled && Boolean(api) && streamyStatsEnabled,
    staleTime: 60 * 60 * 1000,
  });

  const jellyfinServerId = serverInfo?.Id;

  const { data: recommendationIds, isError: isRecommendationsError } = useQuery(
    {
      queryKey: [
        "streamystats",
        "recommendations",
        type,
        jellyfinServerId,
        settings?.streamyStatsServerUrl,
      ],
      queryFn: async (): Promise<string[]> => {
        if (
          !settings?.streamyStatsServerUrl ||
          !api?.accessToken ||
          !jellyfinServerId
        ) {
          return [];
        }

        const streamyStatsApi = createStreamystatsApi({
          serverUrl: settings.streamyStatsServerUrl,
          jellyfinToken: api.accessToken,
        });

        const response = await streamyStatsApi.getRecommendationIds(
          jellyfinServerId,
          type,
          limit,
        );

        return type === "Movie" ? response.data.movies : response.data.series;
      },
      enabled:
        enabled &&
        streamyStatsEnabled &&
        Boolean(api?.accessToken) &&
        Boolean(jellyfinServerId) &&
        Boolean(user?.Id),
      staleTime: 60 * 1000,
      refetchInterval: 60 * 1000,
      refetchOnWindowFocus: false,
    },
  );

  const { data: items, isError: isItemsError } = useQuery({
    queryKey: [
      "streamystats",
      "recommendations",
      "items",
      type,
      recommendationIds,
    ],
    queryFn: async (): Promise<BaseItemDto[]> => {
      if (!api || !user?.Id || !recommendationIds?.length) {
        return [];
      }

      const response = await getLibraryApi(api).getItems({
        userId: user.Id,
        ids: recommendationIds,
        fields: ["PrimaryImageAspectRatio", "Genres"],
        enableImageTypes: ["Primary", "Backdrop", "Thumb"],
      });

      return response.data.Items || [];
    },
    enabled:
      Boolean(recommendationIds?.length) && Boolean(api) && Boolean(user?.Id),
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  if (!streamyStatsEnabled || isRecommendationsError || isItemsError)
    return null;
  return <TVItemRow title={title} items={items} onItemFocus={onItemFocus} />;
};
