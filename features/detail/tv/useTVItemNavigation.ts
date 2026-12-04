import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import useRouter from "@/hooks/useAppRouter";

/** Where the item page's people, series, season, episode and collection cards lead. */
export function useTVItemNavigation(item: BaseItemDto | null | undefined) {
  const router = useRouter();

  const handleActorPress = useCallback(
    (personId: string) => {
      // The id comes from the server: encoded, it stays one path segment
      // whatever it contains.
      router.push(`/(auth)/persons/${encodeURIComponent(personId)}`);
    },
    [router],
  );

  const handleSeriesPress = useCallback(() => {
    if (item?.SeriesId) {
      router.push(`/(auth)/series/${item.SeriesId}`);
    }
  }, [router, item?.SeriesId]);

  const handleSeasonPress = useCallback(() => {
    if (item?.SeriesId && item?.ParentIndexNumber) {
      router.push(
        `/(auth)/series/${item.SeriesId}?seasonIndex=${item.ParentIndexNumber}`,
      );
    }
  }, [router, item?.SeriesId, item?.ParentIndexNumber]);

  const handleEpisodePress = useCallback(
    (episode: BaseItemDto) => {
      const navigation = getItemNavigation(episode, "(home)");
      router.replace(navigation as any);
    },
    [router],
  );

  const handleCollectionPress = useCallback(
    (collection: BaseItemDto) => {
      if (!collection.Id) return;
      router.push(getItemNavigation(collection, "(home)") as any);
    },
    [router],
  );

  return {
    handleActorPress,
    handleSeriesPress,
    handleSeasonPress,
    handleEpisodePress,
    handleCollectionPress,
  };
}
