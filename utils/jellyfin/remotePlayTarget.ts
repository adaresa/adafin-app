import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";

/**
 * What another device is asked to play for an item: a show's next episode. The
 * server would turn the show into all its episodes, and start with the first.
 */
export const remotePlayTarget = async (
  api: Api,
  userId: string | undefined,
  item: BaseItemDto,
): Promise<BaseItemDto> => {
  if (item.Type !== "Series" || !item.Id) return item;
  const { data } = await getShowApi(api).getNextUp({
    userId,
    seriesId: item.Id,
    limit: 1,
  });
  // Everything watched: from the start, as the server has it.
  return data.Items?.[0] ?? item;
};
