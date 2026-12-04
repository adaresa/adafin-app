import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { getVersionItemId } from "@/utils/jellyfin/versionItem";

/**
 * The item whose UserData belongs to the selected version, like jellyfin-web's
 * GET /Items/{selectedSourceId}; `item` until it loads or when it does not
 * apply. `mediaSources` are the versions: the item page's `item` lacks them.
 */
export const useVersionItem = (
  item: BaseItemDto | null | undefined,
  mediaSources: MediaSourceInfo[] | null | undefined,
  mediaSourceId: string | null | undefined,
): BaseItemDto | null | undefined =>
  useVersionItemState(item, mediaSources, mediaSourceId).versionItem;

/**
 * Also says whether the version item is still loading: meanwhile `versionItem`
 * is the primary standing in, so controls acting on its UserData wait. A
 * failed request is not pending.
 */
export const useVersionItemState = (
  item: BaseItemDto | null | undefined,
  mediaSources: MediaSourceInfo[] | null | undefined,
  mediaSourceId: string | null | undefined,
): { versionItem: BaseItemDto | null | undefined; isPending: boolean } => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const offline = useOfflineMode();

  const serverVersion = useServerVersion({ enabled: !offline });

  const versionItemId = getVersionItemId(
    item,
    mediaSources,
    mediaSourceId,
    serverVersion,
    offline,
  );

  // Under ["item", id] so the played toggle and post-playback invalidation reach it.
  const { data: versionItem, isLoading } = useQuery({
    queryKey: ["item", versionItemId, "version"],
    queryFn: () =>
      getUserItemData({ api, itemId: versionItemId, userId: user?.Id }),
    enabled: !!api && !!user?.Id && !!versionItemId,
  });

  return {
    versionItem: versionItemId && versionItem ? versionItem : item,
    isPending: !!versionItemId && isLoading,
  };
};
