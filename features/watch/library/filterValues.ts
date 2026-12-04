import type { Api } from "@jellyfin/sdk";
import type { QueryFiltersLegacy } from "@jellyfin/sdk/lib/generated-client/models";
import { getFilterApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { Platform } from "react-native";

type FilterValuesKey = "Genres" | "Years" | "Tags";

/** The genres, years or tags the server lists under `parentId`. */
export const fetchFilterValues = async <K extends FilterValuesKey>(
  api: Api,
  userId: string | undefined,
  parentId: string,
  key: K,
): Promise<NonNullable<QueryFiltersLegacy[K]>> => {
  const response = await getFilterApi(api).getQueryFiltersLegacy({
    userId,
    parentId,
  });
  return response.data[key] || [];
};

/**
 * The TV filter buttons' choices for a library or collection. The phone's
 * chips ask for their own (FilterButton's queryFn).
 */
export const useTVFilterValues = (
  api: Api | null,
  userId: string | undefined,
  parentId: string,
) => {
  const enabled = Platform.isTV && !!api && !!userId && !!parentId;

  const { data: genres } = useQuery({
    queryKey: ["filters", "Genres", "tvGenreFilter", parentId],
    queryFn: async () => {
      if (!api) return [];
      return fetchFilterValues(api, userId, parentId, "Genres");
    },
    enabled,
  });

  const { data: years } = useQuery({
    queryKey: ["filters", "Years", "tvYearFilter", parentId],
    queryFn: async () => {
      if (!api) return [];
      return fetchFilterValues(api, userId, parentId, "Years");
    },
    enabled,
  });

  const { data: tags } = useQuery({
    queryKey: ["filters", "Tags", "tvTagFilter", parentId],
    queryFn: async () => {
      if (!api) return [];
      return fetchFilterValues(api, userId, parentId, "Tags");
    },
    enabled,
  });

  return { genres, years, tags };
};
