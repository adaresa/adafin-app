import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getItemProgressPercentage } from "@/components/common/ProgressBar";
import { MAX_CARD_IMAGE_WIDTH_PX } from "@/constants/Images";
import { layout, radii } from "@/design/space";
import { type as typeScale } from "@/design/type";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { toImagePixels } from "@/utils/jellyfin/image/imagePixels";
import { isLiveBroadcast } from "@/utils/jellyfin/media/isLiveBroadcast";

/** One card, prebuilt; the card view is presentational. */
export type CardData = {
  id: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  /** 0...1. */
  progress?: number;
  unwatched?: boolean;
  unplayedCount?: number;
  /** Corner pill text other than the unplayed count (downloaded episodes); wins over it. */
  badgeLabel?: string | null;
  /** A third line derivable from the item; anything that subscribes is a slot. */
  detail?: string | null;
  live?: boolean;
  dimmed?: boolean;
  aspectRatio?: number;
};

export type CardKind = "wide" | "portrait" | "rowWide";

/** Per-item extras a screen hangs on a card. Memoize them: a new identity re-renders every cell. */
export type CardSlots = {
  overlay?: (card: CardData) => React.ReactNode;
  trailing?: (card: CardData) => React.ReactNode;
  footer?: (card: CardData) => React.ReactNode;
};

/** Room so the cards' shadow isn't clipped. */
const CARD_VERTICAL_PADDING = 6;

/** Card geometry for every kind of row, so a card and its reserved space never drift. */
export const CARD_LAYOUTS: Record<
  CardKind,
  {
    cardWidth: number;
    aspectRatio: number;
    cornerRadius: number;
    spacing: number;
    contentInset: number;
    frostFraction: number;
    verticalPadding: number;
  }
> = {
  wide: {
    cardWidth: 200,
    aspectRatio: 16 / 9,
    cornerRadius: 14,
    spacing: 10,
    contentInset: 16,
    frostFraction: 0.45,
    verticalPadding: CARD_VERTICAL_PADDING,
  },
  portrait: {
    cardWidth: 118,
    aspectRatio: 10 / 15,
    cornerRadius: radii.image,
    spacing: layout.cardGap,
    contentInset: 16,
    // Its text sits under the artwork.
    frostFraction: 0,
    verticalPadding: CARD_VERTICAL_PADDING,
  },
  // Text sits beside the artwork on a list row, so no frost band.
  rowWide: {
    cardWidth: 128,
    aspectRatio: 16 / 9,
    cornerRadius: 8,
    spacing: 12,
    contentInset: 16,
    frostFraction: 0,
    verticalPadding: 0,
  },
};

export const cardRowHeight = (kind: CardKind) => {
  const { cardWidth, aspectRatio, verticalPadding } = CARD_LAYOUTS[kind];
  return cardWidth / aspectRatio + verticalPadding * 2;
};

export const POSTER_TITLE_GAP = 8;
export const POSTER_SUBTITLE_GAP = 2;

/** One line, or two with larger text, as on Home's posters. */
export const posterTitleLines = (fontScale: number) => (fontScale > 1 ? 2 : 1);

/** The title and subtitle under a poster, reserved because a row or grid can't measure them. */
export const posterTextHeight = (fontScale: number) =>
  Math.ceil(
    POSTER_TITLE_GAP +
      POSTER_SUBTITLE_GAP +
      fontScale *
        (posterTitleLines(fontScale) * typeScale.cardTitle.lineHeight +
          typeScale.caption.lineHeight),
  );

/** Artwork request width in pixels, capped to the widest card. Converted once per build. */
const cardImageWidth = (cardWidth: number) =>
  Math.min(toImagePixels(cardWidth), MAX_CARD_IMAGE_WIDTH_PX);

/** Which episode this is, or when it came out; shared with cards built outside `buildItemCards`. */
export const cardSubtitle = (
  item: BaseItemDto,
  episodeLabel?: string,
): string | null => {
  if (item.Type === "Episode") {
    const episodeNumber = `S${item.ParentIndexNumber}:E${item.IndexNumber}`;
    if (episodeLabel === undefined) {
      return `${episodeNumber} - ${item.SeriesName ?? ""}`;
    }

    const hasEpisodeNumber =
      item.ParentIndexNumber != null && item.IndexNumber != null;
    return [hasEpisodeNumber ? episodeNumber : null, episodeLabel]
      .filter(Boolean)
      .join(" - ");
  }
  return item.ProductionYear ? String(item.ProductionYear) : null;
};

const isMovieOrEpisode = (item: BaseItemDto) =>
  item.Type === "Movie" || item.Type === "Episode";
const isAggregate = (item: BaseItemDto) =>
  item.Type === "Series" || item.Type === "BoxSet";

const isContainer = (item: BaseItemDto) =>
  item.Type === "Series" ||
  item.Type === "Season" ||
  item.Type === "BoxSet" ||
  item.Type === "Playlist" ||
  item.Type === "Folder" ||
  item.Type === "CollectionFolder" ||
  item.Type === "UserView" ||
  item.Type === "MusicAlbum" ||
  item.Type === "MusicArtist";

/** 0 for containers: their PlayedPercentage describes some episode inside, not the series. */
export const itemProgressFraction = (item: BaseItemDto): number =>
  isContainer(item) ? 0 : getItemProgressPercentage(item) / 100;

/** Only these have portrait artwork; albums, artists, playlists and folders are square. */
const hasPortraitArtwork = (item: BaseItemDto) =>
  item.Type === "Movie" ||
  item.Type === "Series" ||
  item.Type === "Season" ||
  item.Type === "BoxSet" ||
  item.Type === "Episode" ||
  item.Type === "Person";

const latestCardText = (item: BaseItemDto) => {
  if (!item.SeriesName) return null;
  if (item.Type === "Season") {
    return { title: item.SeriesName, subtitle: item.Name };
  }
  if (item.Type !== "Episode") return null;

  return {
    title: item.SeriesName,
    subtitle: cardSubtitle(item, item.Name ?? ""),
  };
};

type BuildOptions = {
  api?: Api | null;
  kind: CardKind;
  /** Layout points; sizes the artwork request. A grid passes its column width. */
  cardWidth?: number;
  useEpisodePoster?: boolean;
  /** A TV child's series name before its own, as Jellyfin Web does. */
  showParentTitle?: boolean;
  /** Every other card is faded back. */
  selectedId?: string | null;
};

/** `BaseItemDto` → card: the one place for labels, images and badges. */
export function buildItemCards(
  items: BaseItemDto[],
  {
    api,
    kind,
    cardWidth,
    useEpisodePoster = false,
    showParentTitle = false,
    selectedId,
  }: BuildOptions,
): CardData[] {
  if (!api) return [];

  const layout = CARD_LAYOUTS[kind];
  const imageWidth = cardImageWidth(cardWidth ?? layout.cardWidth);
  const imageHeight = imageWidth / layout.aspectRatio;

  return items.flatMap((item) => {
    if (!item.Id) return [];

    const parentFirstText = showParentTitle ? latestCardText(item) : null;
    const title = parentFirstText?.title ?? item.Name ?? "";
    const subtitle = parentFirstText
      ? parentFirstText.subtitle
      : cardSubtitle(item);

    const unplayed = item.UserData?.UnplayedItemCount ?? 0;
    const imageUrl =
      kind === "portrait"
        ? getItemImageUrl(api, item, "poster", {
            width: imageWidth,
            pixels: true,
          })
        : getItemImageUrl(api, item, "wide", {
            preferEpisodeImage: useEpisodePoster,
            width: imageWidth,
            height: imageHeight,
            pixels: true,
          });

    const progress = itemProgressFraction(item);
    // Strict === false: no UserData means unknown, so no dot.
    const unwatched = isMovieOrEpisode(item) && item.UserData?.Played === false;
    const unplayedCount =
      isAggregate(item) && !item.UserData?.Played ? unplayed : 0;
    const dimmed = selectedId != null && item.Id !== selectedId;
    // Only portrait rows and grids mix in items without a poster.
    const aspectRatio =
      kind === "portrait" && !hasPortraitArtwork(item) ? 1 : undefined;

    return [
      {
        id: item.Id,
        title,
        subtitle,
        imageUrl,
        progress,
        unwatched,
        unplayedCount,
        live: isLiveBroadcast(item),
        dimmed,
        aspectRatio,
      },
    ];
  });
}
