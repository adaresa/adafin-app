import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi, getUserDataApi } from "@jellyfin/sdk/lib/utils/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

// itemId -> isFavorite, shared by every component.
const favoritesAtom = atom<Record<string, boolean>>({});

export const useFavorite = (item: BaseItemDto) => {
  const queryClient = useQueryClient();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [favorites, setFavorites] = useAtom(favoritesAtom);

  const itemId = item.Id ?? "";

  const known = itemId
    ? (favorites[itemId] ?? item.UserData?.IsFavorite)
    : item.UserData?.IsFavorite;
  // A downloaded song is kept without it, as it would go stale: the server's says.
  const { data: fetched } = useQuery({
    queryKey: ["item", itemId, "favorite"],
    queryFn: async () => {
      if (!api || !user?.Id) return null;
      const { data } = await getLibraryApi(api).getItems({
        ids: [itemId],
        userId: user.Id,
      });
      return data.Items?.[0] ?? null;
    },
    enabled: Boolean(itemId && api && user?.Id) && known === undefined,
  });
  const isFavorite = known ?? fetched?.UserData?.IsFavorite;

  useEffect(() => {
    if (itemId && item.UserData?.IsFavorite !== undefined) {
      setFavorites((prev) => ({
        ...prev,
        [itemId]: item.UserData!.IsFavorite!,
      }));
    }
  }, [itemId, item.UserData?.IsFavorite, setFavorites]);

  const setIsFavorite = useCallback(
    (value: boolean | undefined) => {
      if (!itemId) return;
      setFavorites((prev) => {
        if (value !== undefined) return { ...prev, [itemId]: value };
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    },
    [itemId, setFavorites],
  );

  // Read by mutationFn, which would otherwise close over stale values.
  const itemRef = useRef(item);
  const apiRef = useRef(api);
  const userRef = useRef(user);

  useEffect(() => {
    itemRef.current = item;
  }, [item]);

  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const itemQueryKeyPrefix = useMemo(
    () => ["item", item.Id] as const,
    [item.Id],
  );

  const updateItemInQueries = useCallback(
    (nextIsFavorite: boolean) => {
      queryClient.setQueriesData<BaseItemDto | null | undefined>(
        { queryKey: itemQueryKeyPrefix },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            UserData: {
              Key: "",
              ...old.UserData,
              IsFavorite: nextIsFavorite,
            },
          };
        },
      );
    },
    [itemQueryKeyPrefix, queryClient],
  );

  const favoriteMutation = useMutation({
    mutationFn: async (nextIsFavorite: boolean) => {
      const currentApi = apiRef.current;
      const currentUser = userRef.current;
      const currentItem = itemRef.current;

      if (!currentApi || !currentUser?.Id || !currentItem?.Id) {
        return;
      }

      const userDataApi = getUserDataApi(currentApi);
      const request = { itemId: currentItem.Id, userId: currentUser.Id };
      const response = nextIsFavorite
        ? await userDataApi.markFavoriteItem(request)
        : await userDataApi.unmarkFavoriteItem(request);
      return response.data;
    },
    onMutate: async (nextIsFavorite: boolean) => {
      await queryClient.cancelQueries({ queryKey: itemQueryKeyPrefix });

      const previousIsFavorite = isFavorite;
      const previousQueries = queryClient.getQueriesData<BaseItemDto | null>({
        queryKey: itemQueryKeyPrefix,
      });

      setIsFavorite(nextIsFavorite);
      updateItemInQueries(nextIsFavorite);

      return { previousIsFavorite, previousQueries };
    },
    onError: (_err, _nextIsFavorite, context) => {
      if (context?.previousQueries) {
        for (const [queryKey, data] of context.previousQueries) {
          queryClient.setQueryData(queryKey, data);
        }
      }
      setIsFavorite(context?.previousIsFavorite);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: itemQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: ["home", "favorites"] });
    },
  });

  const toggleFavorite = useCallback(() => {
    favoriteMutation.mutate(!isFavorite);
  }, [favoriteMutation, isFavorite]);

  return {
    isFavorite,
    toggleFavorite,
    favoriteMutation,
  };
};
