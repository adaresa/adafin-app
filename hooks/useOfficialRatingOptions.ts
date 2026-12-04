import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { getLibraryItemTypes } from "@/features/watch/library/libraryItemsQuery";
import { fetchOfficialRatings } from "@/features/watch/library/officialRatings";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

/**
 * A library's official ratings (see fetchOfficialRatings); the phone chip and
 * TV sheet share the key. Off until the library loads: it gives the item type.
 */
export const useOfficialRatingOptions = (
  libraryId: string,
  collectionType: BaseItemDto["CollectionType"],
  enabled: boolean,
) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const itemTypes = getLibraryItemTypes(collectionType);

  const { data } = useQuery({
    // Per user: only what the user may see.
    queryKey: ["filters", "OfficialRatings", libraryId, itemTypes, user?.Id],
    queryFn: async () => {
      if (!api) return [];
      return fetchOfficialRatings(api, {
        userId: user?.Id,
        parentId: libraryId,
        includeItemTypes: itemTypes,
      });
    },
    enabled: enabled && !!api && !!user?.Id && !!libraryId,
    // An off reader is not re-rendered when the other's answer lands.
    subscribed: enabled,
  });

  return data;
};
