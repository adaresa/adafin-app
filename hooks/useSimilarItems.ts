import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
  SIMILAR_ITEMS_LIMIT,
  SIMILAR_ITEMS_SOURCE_TYPES,
} from "@/constants/Recommendations";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

/** Similar movies or series, in the server's order; other kinds ask nothing. */
export const useSimilarItems = (
  item: Pick<BaseItemDto, "Id" | "Type"> | null | undefined,
) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const itemId = item?.Id;
  const type = item?.Type;
  const hasSimilarItems = !!type && SIMILAR_ITEMS_SOURCE_TYPES.includes(type);

  return useQuery<BaseItemDto[]>({
    // A list cached under a smaller limit would be served for the longer one.
    queryKey: ["similarItems", itemId, SIMILAR_ITEMS_LIMIT],
    queryFn: async () => {
      if (!api || !user?.Id || !itemId) return [];
      const response = await getLibraryApi(api).getSimilarItems({
        itemId,
        userId: user.Id,
        limit: SIMILAR_ITEMS_LIMIT,
      });

      // Older servers than Jellyfin 12 mix trailers and live TV into a movie's.
      return (response.data.Items ?? []).filter(
        (similar) => similar.Type === type,
      );
    },
    enabled: !!api && !!user?.Id && !!itemId && hasSimilarItems,
    staleTime: Number.POSITIVE_INFINITY,
  });
};
