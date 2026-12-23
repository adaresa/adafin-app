import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { resolveItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

/** The page's picture. Without a backdrop, the poster stands beside the words instead. */
export const tvDetailImages = (
  api: Api | null | undefined,
  item: BaseItemDto,
  window: { width: number; height: number },
): { backdropUrl?: string; posterUrl?: string } => {
  const found = resolveItemImageUrl(api, item, "backdrop", window);
  if (!found) return {};
  // The last resort is the title's own picture: wide for an episode, else a poster.
  const isPoster = found.ref.type === "Primary" && item.Type !== "Episode";
  return isPoster ? { posterUrl: found.url } : { backdropUrl: found.url };
};
