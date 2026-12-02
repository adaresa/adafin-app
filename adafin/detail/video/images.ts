import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  DETAIL_HERO_MIN_HEIGHT,
  DETAIL_POSTER_WIDTH,
} from "@/adafin/constants";
import { aspect } from "@/adafin/design/space";
import type { CardImage } from "@/adafin/media/cardModel";
import { resolveItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { storage } from "@/utils/mmkv";

const image = (
  found: ReturnType<typeof resolveItemImageUrl>,
  shape: number,
): CardImage => ({
  uri: found?.url,
  blurhash: found?.ref.blurhash,
  aspect: shape,
  fit: "fill",
});

/**
 * The hero's two images for a video title (design brief §4.4 slot 1):
 *
 * - the backdrop: a film's or a show's Backdrop, an episode's own still (or
 *   its show's art). The backdrop kind falls back to the poster, which is no
 *   backdrop: then there is none, and the hero blurs the poster instead;
 * - the poster: the title's, an episode's show's.
 *
 * Offline, a show's page draws the poster the download saved (upstream's
 * series page reads it the same way).
 */
export const heroImages = (
  api: Api | null | undefined,
  item: BaseItemDto,
  offline: boolean,
  windowWidth: number,
): { backdrop?: CardImage; poster: CardImage } => {
  const saved = offline && item.Id ? storage.getString(item.Id) : undefined;
  if (saved) {
    return {
      poster: {
        uri: `data:image/jpeg;base64,${saved}`,
        aspect: aspect.poster,
        fit: "fill",
      },
    };
  }
  const width = windowWidth;
  const isEpisode = item.Type === "Episode";
  const found = resolveItemImageUrl(
    api,
    item,
    isEpisode ? "wide" : "backdrop",
    {
      width,
      height: Math.max(DETAIL_HERO_MIN_HEIGHT, Math.round((width * 9) / 16)),
      preferEpisodeImage: isEpisode,
    },
  );
  const isBackdrop = isEpisode || found?.ref.type !== "Primary";
  const poster = resolveItemImageUrl(api, item, "poster", {
    width: DETAIL_POSTER_WIDTH,
    height: Math.round(DETAIL_POSTER_WIDTH / aspect.poster),
  });
  return {
    backdrop: found && isBackdrop ? image(found, aspect.landscape) : undefined,
    poster: image(poster, aspect.poster),
  };
};
