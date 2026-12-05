import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { AxiosError } from "axios";
import { isJellyfinItem } from "@/utils/jellyfin/jellyfin";

export const getUserItemData = async ({
  api,
  itemId,
  userId,
}: {
  api: Api | null | undefined;
  itemId: string | null | undefined;
  userId: string | null | undefined;
}): Promise<BaseItemDto | null> => {
  if (!api || !itemId || !userId) {
    return null;
  }
  const response = await getLibraryApi(api).getItem({ itemId, userId });
  // Thrown, so a portal page is never cached as the item; the query keeps
  // what it had and retries.
  if (!isJellyfinItem(response.data)) {
    throw new AxiosError(
      "Response is not an item",
      AxiosError.ERR_BAD_RESPONSE,
      response.config,
      response.request,
      response,
    );
  }
  return response.data;
};
