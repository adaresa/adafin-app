import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { LOGO_HEIGHT } from "@/constants/Images";
import {
  TV_DETAIL_EPISODE_WIDTH_RATIO,
  TV_DETAIL_POSTER_WIDTH_RATIO,
} from "@/constants/TVDetailLayout";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { apiAtom } from "@/providers/JellyfinProvider";
import type { Settings } from "@/utils/atoms/settings";
import {
  getItemImageUrl,
  getRelatedPosterUrl,
} from "@/utils/jellyfin/image/getItemImageUrl";

/** The item page's logo, its picture box, and an episode's series and season posters. */
export function useTVItemImages(
  item: BaseItemDto | null | undefined,
  settings: Settings,
  windowWidth: number,
) {
  const [api] = useAtom(apiAtom);
  const sizes = useScaledTVSizes();

  // The box the page draws the item's picture in, see the right-hand column.
  const detailImageWidth =
    item?.Type === "Episode"
      ? windowWidth * TV_DETAIL_EPISODE_WIDTH_RATIO
      : windowWidth * TV_DETAIL_POSTER_WIDTH_RATIO;
  const detailImageHeight =
    item?.Type === "Episode"
      ? (detailImageWidth * 9) / 16
      : (detailImageWidth * 3) / 2;

  const logoUrl = useMemo(
    () =>
      getItemImageUrl(api, item, "logo", {
        height: LOGO_HEIGHT,
      }),
    [api, item],
  );

  const seriesImageUrl = useMemo(
    () =>
      item?.Type === "Episode"
        ? getRelatedPosterUrl(api, item, "seriesPrimary", {
            width: sizes.posters.poster,
          })
        : null,
    [api, item, sizes.posters.poster],
  );

  const seasonImageUrl = useMemo(
    () =>
      item?.Type === "Episode"
        ? getRelatedPosterUrl(api, item, "seasonPrimary", {
            width: sizes.posters.poster,
          })
        : null,
    [api, item, sizes.posters.poster],
  );

  // Prefer the episode's still unless showSeriesPosterOnEpisode selects the
  // series-first landscape chain.
  const episodeImageUrl = useMemo(
    () =>
      item?.Type === "Episode"
        ? getItemImageUrl(
            api,
            item,
            settings.showSeriesPosterOnEpisode ? "wide" : "primary",
            { width: detailImageWidth, height: detailImageHeight },
          )
        : null,
    [
      api,
      item,
      settings.showSeriesPosterOnEpisode,
      detailImageWidth,
      detailImageHeight,
    ],
  );

  return {
    detailImageWidth,
    detailImageHeight,
    logoUrl,
    seriesImageUrl,
    seasonImageUrl,
    episodeImageUrl,
  };
}
