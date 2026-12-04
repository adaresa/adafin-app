import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import type { TideIconName } from "@/design/components/TideIcon";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel } from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { seerrYear } from "@/utils/media/fromSeerr";
import { type SeerrTitle, seerrTitleName } from "./model";
import type { RequestTarget } from "./RequestSheet";
import type { DiscoverRowKey } from "./useSearchData";

/** A Seerr title as the sheet's first draw: what the result already holds. */
export const targetOf = (title: SeerrTitle): RequestTarget => ({
  mediaType: title.mediaType!,
  id: title.id,
  title: seerrTitleName(title),
  posterPath: title.posterPath,
  year: seerrYear(title),
  overview: title.overview,
});

/** Library items on the shared card model; one it cannot draw is left out. */
export const jellyfinRows = (
  items: BaseItemDto[],
  options: { api: Api | null; t: TFunction; posterWidth: number },
) =>
  items
    .map((item) => ({ item, card: fromJellyfin(item, options) }))
    .filter((row): row is { item: BaseItemDto; card: CardModel } =>
      Boolean(row.card),
    );

/** A library title's second line: kind, year and what's left. */
export const watchDetail = (
  t: TFunction,
  item: BaseItemDto,
  card: CardModel,
): string =>
  item.Type === "Episode"
    ? (card.subtitle ?? card.mediaLabel)
    : [
        card.mediaLabel,
        item.ProductionYear ? String(item.ProductionYear) : undefined,
        card.progress?.left,
      ]
        .filter(Boolean)
        .join(" · ") || mediaLabel(t, card.mediaKind);

/** A person's, a collection's or music's kind, in words and as a glyph. */
export const moreKind = (
  t: TFunction,
  item: BaseItemDto,
): { label: string; icon: TideIconName; round: boolean } => {
  switch (item.Type) {
    case "Person":
      return {
        label: t("adafin.search.kind_person"),
        icon: "person",
        round: true,
      };
    case "BoxSet":
      return {
        label: t("adafin.search.kind_collection"),
        icon: "collections",
        round: false,
      };
    case "MusicArtist":
      return {
        label: t("adafin.search.kind_artist"),
        icon: "music",
        round: true,
      };
    case "MusicAlbum":
      return {
        label: t("adafin.search.kind_album"),
        icon: "music",
        round: false,
      };
    case "Playlist":
      return {
        label: t("adafin.search.kind_playlist"),
        icon: "music",
        round: false,
      };
    default:
      return {
        label: t("adafin.search.kind_song"),
        icon: "music",
        round: false,
      };
  }
};

export const DISCOVER_TITLES: Record<DiscoverRowKey, (t: TFunction) => string> =
  {
    trending: (t) => t("search.trending"),
    popular_movies: (t) => t("search.popular_movies"),
    popular_tv: (t) => t("search.popular_tv"),
    upcoming_movies: (t) => t("search.upcoming_movies"),
    upcoming_tv: (t) => t("search.upcoming_tv"),
  };
