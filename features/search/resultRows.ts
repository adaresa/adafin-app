import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import type { TideIconName } from "@/design/components/TideIcon";
import { MediaType } from "@/features/seerr/types";
import type { CardModel } from "@/utils/media/cardModel";
import { mediaLabel } from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { fromSeerr, seerrKey, seerrYear } from "@/utils/media/fromSeerr";
import type { DiscoverRowKey } from "./discoverRows";
import { type SeerrTitle, seerrTitleName } from "./model";
import type { RequestTarget } from "./RequestSheet";
import { titleRequestState } from "./requestStatus";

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

/** Out of ten; a title nobody has rated has none. */
const ratingOf = (title: SeerrTitle): string | undefined =>
  title.voteAverage ? `★ ${title.voteAverage.toFixed(1)}` : undefined;

/**
 * Seerr's titles as poster cards: under each its request status, or the year
 * and rating (the kind and rating where films and shows are `mixed`).
 */
export const seerrShelfCards = (
  titles: SeerrTitle[],
  t: TFunction,
  api: Parameters<typeof fromSeerr>[1]["api"],
  mixed = false,
  /** Where one name can stand for many: the year too, first. */
  dated = !mixed,
) => {
  const byKey = new Map<string, SeerrTitle>();
  const cards = titles.map((entry) => {
    byKey.set(seerrKey(entry), entry);
    const state = titleRequestState(entry.mediaInfo);
    const label =
      state === "none" ? undefined : t(`adafin.search.status.${state}`);
    const card = fromSeerr(entry, {
      t,
      api,
      subtitle:
        label === undefined
          ? [
              dated && seerrYear(entry),
              mixed &&
                mediaLabel(
                  t,
                  entry.mediaType === MediaType.MOVIE ? "movie" : "show",
                ),
              ratingOf(entry),
            ]
              .filter(Boolean)
              .join(" · ") || undefined
          : label,
    });
    const detail = mixed
      ? fromSeerr(entry, { t, api }).subtitle
      : [seerrYear(entry), ratingOf(entry)].filter(Boolean).join(" · ");
    return { ...card, request: { state, label, detail } };
  });
  return { cards, byKey };
};
