/**
 * Jellyfin items as cards: movies, series and episodes (design brief §4.1).
 * Images go through upstream's `resolveItemImageUrl`, so the image
 * convention's fallback chains and sizes hold; taps go where upstream's own
 * cards go.
 */
import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import type { TFunction } from "i18next";
import { aspect, sizes } from "@/adafin/design/space";
import { resolveItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { ImageKind } from "@/utils/jellyfin/image/resolveItemImage";
import {
  type CardImage,
  type CardKind,
  type CardModel,
  type CardProgress,
  clampFraction,
  type MediaKind,
  type UnitModel,
  type UnitStatus,
} from "./cardModel";
import {
  episodePosition,
  episodePositionSpoken,
  finishedLabel,
  mediaLabel,
  newBadgeLabel,
  runtime,
  spoken,
  ticksToMinutes,
  timeLeft,
} from "./format";

export interface JellyfinCardOptions {
  api: Api | null | undefined;
  t: TFunction;
  /**
   * New units since the last visit. Jellyfin has no such count (brief §7),
   * so the feed that knows passes it.
   */
  newCount?: number;
  /** A downloaded copy is on this device. */
  downloaded?: boolean;
  /** An unstarted unit offered as the next one to play. */
  nextUp?: boolean;
  /** The widths the card draws its images at, for the request size. */
  posterWidth?: number;
  wideWidth?: number;
}

const KINDS: Record<string, { kind: CardKind; media: MediaKind }> = {
  Movie: { kind: "movie", media: "movie" },
  Series: { kind: "series", media: "show" },
  Episode: { kind: "episode", media: "show" },
};

/**
 * Upstream's `getItemNavigation` for these three types. It lives in
 * TouchableItemRouter, whose imports reach the whole provider tree, too much
 * for an adapter that only builds data.
 */
const routeOf = (kind: CardKind, id: string): Href =>
  kind === "series"
    ? { pathname: "/series/[id]", params: { id } }
    : { pathname: "/items/page", params: { id } };

const image = (
  api: Api | null | undefined,
  item: BaseItemDto,
  kind: ImageKind,
  box: { width: number; aspect: number },
  preferEpisodeImage?: boolean,
): CardImage => {
  const found = resolveItemImageUrl(api, item, kind, {
    width: box.width,
    height: Math.round(box.width / box.aspect),
    preferEpisodeImage,
  });
  return {
    uri: found?.url,
    blurhash: found?.ref.blurhash,
    aspect: box.aspect,
    fit: "fill",
  };
};

/** Where you are and what's left, for a movie or an episode. */
const playbackProgress = (
  item: BaseItemDto,
  where: string | undefined,
  media: MediaKind,
  options: JellyfinCardOptions,
): CardProgress | undefined => {
  const { t } = options;
  const data = item.UserData;
  if (data?.Played)
    return { fraction: 1, where, left: finishedLabel(t, media) };
  const position = data?.PlaybackPositionTicks ?? 0;
  const length = item.RunTimeTicks ?? 0;
  if (position > 0 && length > 0) {
    const fraction = clampFraction(
      data?.PlayedPercentage != null
        ? data.PlayedPercentage / 100
        : position / length,
    );
    return {
      fraction,
      where,
      left: timeLeft(t, ticksToMinutes(length - position)),
    };
  }
  if (options.nextUp) {
    return { fraction: 0, where, left: t("adafin.media.next_up") };
  }
  return undefined;
};

/**
 * A movie, series or episode as a card; undefined for any other item type,
 * which the caller leaves out.
 */
export const fromJellyfin = (
  item: BaseItemDto,
  options: JellyfinCardOptions,
): CardModel | undefined => {
  const known = item.Type ? KINDS[item.Type] : undefined;
  if (!item.Id || !known) return undefined;
  const { api, t } = options;
  const { kind, media } = known;
  const label = mediaLabel(t, media);
  const isEpisode = kind === "episode";

  const where = isEpisode
    ? episodePosition(t, item.ParentIndexNumber, item.IndexNumber)
    : kind === "movie"
      ? label
      : undefined;
  const progress =
    kind === "series"
      ? undefined
      : playbackProgress(item, where, media, options);
  const newCount = options.newCount ?? 0;
  const title = (isEpisode ? item.SeriesName : item.Name) ?? item.Name ?? "";
  const subtitle = isEpisode
    ? [where, item.Name].filter(Boolean).join(" · ")
    : undefined;

  return {
    id: item.Id,
    kind,
    mediaKind: media,
    mediaLabel: label,
    title,
    subtitle: subtitle || undefined,
    poster: image(api, item, "poster", {
      width: options.posterWidth ?? sizes.posterWidth,
      aspect: aspect.poster,
    }),
    wide: image(
      api,
      item,
      "wide",
      {
        width: options.wideWidth ?? sizes.continueWidth,
        aspect: aspect.landscape,
      },
      isEpisode,
    ),
    progress,
    badges: {
      newCount,
      newLabel: newBadgeLabel(t, newCount),
      downloaded: options.downloaded ?? false,
      finished: item.UserData?.Played ?? false,
    },
    route: routeOf(kind, item.Id),
    accessibilityLabel: spoken(
      title,
      label,
      isEpisode &&
        episodePositionSpoken(t, item.ParentIndexNumber, item.IndexNumber),
      isEpisode && item.Name !== title ? (item.Name ?? undefined) : undefined,
      progress?.left,
      newCount > 0 && newBadgeLabel(t, newCount),
      options.downloaded && t("adafin.media.downloaded"),
    ),
  };
};

/** An episode as a unit row on a series page (brief §4.4, slot 6). */
export const unitFromJellyfin = (
  item: BaseItemDto,
  options: JellyfinCardOptions & { isNew?: boolean },
): UnitModel | undefined => {
  const card = fromJellyfin(item, {
    ...options,
    wideWidth: options.wideWidth ?? sizes.unitThumbWidth,
  });
  if (!card) return undefined;
  const { t } = options;
  const status: UnitStatus = item.UserData?.Played
    ? "finished"
    : options.isNew
      ? "new"
      : card.progress && card.progress.fraction > 0
        ? "inProgress"
        : "unplayed";
  const statusLabel =
    status === "new"
      ? t("adafin.media.new")
      : status === "unplayed"
        ? undefined
        : card.progress?.left;
  const name = item.Name ?? "";
  const rowTitle =
    card.kind === "episode" && item.IndexNumber != null
      ? `${item.IndexNumber}. ${name}`
      : name;
  const minutes = item.RunTimeTicks ? ticksToMinutes(item.RunTimeTicks) : 0;
  const detail = minutes > 0 ? runtime(t, minutes) : undefined;
  return {
    ...card,
    badges: {
      ...card.badges,
      newCount: status === "new" ? 1 : card.badges.newCount,
      newLabel: status === "new" ? t("adafin.media.new") : card.badges.newLabel,
    },
    // On a series page the series is known: the row reads as itself.
    accessibilityLabel: spoken(
      card.kind === "episode"
        ? episodePositionSpoken(t, item.ParentIndexNumber, item.IndexNumber)
        : undefined,
      name,
      detail,
      statusLabel,
      options.downloaded && t("adafin.media.downloaded"),
    ),
    rowTitle,
    detail,
    status,
    statusLabel,
  };
};
