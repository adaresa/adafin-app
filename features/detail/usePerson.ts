import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";

/** How many of a person's titles one page of `fetchTitles` holds. */
export const PERSON_TITLES_PAGE_SIZE = 16;

/** A person, and the films and shows in the library they are in, newest first. */
export function usePerson(personId: string) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);

  const {
    data: person,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["item", personId],
    queryFn: async () =>
      await getUserItemData({
        api,
        userId: user?.Id,
        itemId: personId,
      }),
    enabled: !!personId && !!api,
    staleTime: 60,
  });

  const fetchTitles = useCallback(
    async ({ pageParam }: { pageParam: number }): Promise<BaseItemDto[]> => {
      if (!api || !user?.Id) return [];

      const response = await getLibraryApi(api).getItems({
        userId: user.Id,
        personIds: [personId],
        startIndex: pageParam,
        limit: PERSON_TITLES_PAGE_SIZE,
        sortOrder: ["Descending", "Descending", "Ascending"],
        includeItemTypes: ["Movie", "Series"],
        recursive: true,
        fields: ["ParentId", "PrimaryImageAspectRatio"],
        sortBy: ["PremiereDate", "ProductionYear", "SortName"],
        collapseBoxSetItems: false,
      });

      return response.data.Items ?? [];
    },
    [api, user?.Id, personId],
  );

  return { person, isLoading, refetch, fetchTitles };
}
