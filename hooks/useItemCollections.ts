import type {
  BaseItemDto,
  BaseItemDtoQueryResult,
  ItemFields,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getAuthHeaders } from "@/utils/jellyfin/jellyfin";
import { supportsItemCollections } from "@/utils/jellyfin/serverVersion";

/**
 * The collections (BoxSets) holding an item. Asks nothing until the server is
 * known to be Jellyfin 12 or newer: older ones answer 404.
 */
export const useItemCollections = (
  itemId: string | null | undefined,
  enabled = true,
) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);

  const serverVersion = useServerVersion({ enabled });

  return useQuery<BaseItemDto[]>({
    // Not under ["item", itemId]: the favorite and played toggles rewrite that
    // prefix as the item itself. Per user: visibility differs.
    queryKey: ["itemCollections", itemId, user?.Id],
    queryFn: async () => {
      if (!api || !user?.Id || !itemId) return [];

      // The SDK has no getItemCollections yet.
      const response = await api.axiosInstance.get<BaseItemDtoQueryResult>(
        `${api.basePath}/Items/${itemId}/Collections`,
        {
          params: {
            userId: user.Id,
            fields: "PrimaryImageAspectRatio" satisfies ItemFields,
          },
          headers: getAuthHeaders(api),
        },
      );

      return response.data.Items ?? [];
    },
    enabled:
      !!api &&
      !!user?.Id &&
      !!itemId &&
      enabled &&
      supportsItemCollections(serverVersion),
  });
};
