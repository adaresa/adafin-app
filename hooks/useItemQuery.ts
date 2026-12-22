import { ItemFields } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { Platform } from "react-native";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { cachedListItem } from "@/utils/query/cachedListItem";

type ExtraQueryOptions = {
  gcTime?: number;
  staleTime?: number;
  /** Online on a phone: the item as a list already has it, until the answer. */
  startFromLists?: boolean;
};

export const useItemQuery = (
  itemId: string | undefined,
  isOffline?: boolean,
  fields?: ItemFields[],
  excludeFields?: ItemFields[],
  { startFromLists, ...queryOptions }: ExtraQueryOptions = {},
) => {
  const queryClient = useQueryClient();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const { getDownloadedItemById } = useDownload();

  const finalFields = excludeFields
    ? Object.values(ItemFields).filter(
        (field) => !excludeFields.includes(field),
      )
    : fields;

  return useQuery({
    queryKey: ["item", itemId, finalFields],
    queryFn: async () => {
      if (!itemId) throw new Error("Item ID is required");

      // null, never undefined: React Query takes undefined data for an error.
      if (isOffline) {
        return getDownloadedItemById(itemId)?.item ?? null;
      }

      if (!api || !user) return null;

      const response = await getLibraryApi(api).getItems({
        ids: [itemId],
        userId: user.Id,
        ...(finalFields && { fields: finalFields }),
      });

      // Zero items (deleted on the server, access revoked) is a valid answer.
      return response.data.Items?.[0] ?? null;
    },
    enabled: !!itemId,
    staleTime: isOffline ? Infinity : 60 * 1000,
    refetchInterval: !isOffline && Platform.isTV ? 60 * 1000 : undefined,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    networkMode: "always",
    placeholderData:
      startFromLists && !isOffline && !Platform.isTV
        ? () => cachedListItem(queryClient, itemId)
        : undefined,
    ...queryOptions,
  });
};
