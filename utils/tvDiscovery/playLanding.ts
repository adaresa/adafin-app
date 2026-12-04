import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { TOP_SHELF_PLAY_LOOKUP_TIMEOUT } from "@/constants/TVDiscovery";
import { isPlayableItem } from "@/utils/jellyfin/media/isPlayableItem";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { getTopShelfItemPath } from "./itemPath";

/** The page a play link opens for a container (an old tile or a hand-written link), or null. */
export function getTopShelfPlayLanding(
  item:
    | Pick<
        BaseItemDto,
        "Id" | "Type" | "MediaType" | "SeriesId" | "IndexNumber"
      >
    | null
    | undefined,
): string | null {
  if (!item?.Id || isPlayableItem(item)) return null;

  return getTopShelfItemPath({
    id: item.Id,
    type: item.Type ?? undefined,
    seriesId: item.SeriesId ?? undefined,
    seasonIndex: item.IndexNumber?.toString(),
  });
}

/** Never rejects or waits past `timeoutMs`; null means the link is played as it is. */
export async function lookUpTopShelfPlayItem({
  api,
  userId,
  itemId,
  timeoutMs = TOP_SHELF_PLAY_LOOKUP_TIMEOUT,
}: {
  api: Api | null | undefined;
  userId: string | null | undefined;
  itemId: string;
  timeoutMs?: number;
}): Promise<BaseItemDto | null> {
  if (!api || !userId) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });

  try {
    return await Promise.race([
      getUserItemData({ api, userId, itemId }).catch(() => null),
      gaveUp,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
