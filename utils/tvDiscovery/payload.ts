import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import i18next from "i18next";
import { ADAFIN_URL_SCHEME } from "@/constants/Identity";
import {
  TV_DISCOVERY_LANDSCAPE_HEIGHT,
  TV_DISCOVERY_POSTER_HEIGHT,
  TV_DISCOVERY_POSTER_WIDTH,
} from "@/constants/TVDiscovery";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { isPlayableItem } from "@/utils/jellyfin/media/isPlayableItem";
import { ticksToMs } from "@/utils/time";

const TV_DISCOVERY_ITEM_LIMIT = 12;
const TV_DISCOVERY_SECTION_LIMIT = 3;

export interface TVDiscoveryItem {
  id: string;
  itemType?: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  route: string;
  /** Top Shelf's Play button, and the whole tile on Android TV (a single intent). */
  playRoute?: string;
  /** Android TV's own "Play Next" row. */
  watchNext?: TVWatchNext;
}

export interface TVWatchNext {
  kind: "continue" | "next";
  positionMs?: number;
  durationMs?: number;
  /** Missing for an episode that was never opened. */
  lastPlayedMs?: number;
  /** The TV sorts the row by this, newest first; it keeps Home's order. */
  orderMs?: number;
}

/** Google TV ignores poster_art_aspect_ratio and crops to landscape; Apple TV shows 2:3. */
export type TVDiscoveryImageShape = "poster" | "landscape";

export interface TVDiscoverySection {
  title: string;
  items: TVDiscoveryItem[];
}

export interface TVDiscoveryPayload {
  version: 1;
  updatedAt: string;
  sections: TVDiscoverySection[];
}

function getTVDiscoveryImage(
  item: BaseItemDto,
  api: Api,
  shape: TVDiscoveryImageShape,
  useEpisodeImages: boolean,
): { url: string } | undefined {
  // No art means no image, never an untagged URL that breaks.
  if (shape === "landscape") {
    // As the continue-watching cards, honoring useEpisodeImagesForNextUp.
    const url = getItemImageUrl(api, item, "wide", {
      preferEpisodeImage: useEpisodeImages,
      height: TV_DISCOVERY_LANDSCAPE_HEIGHT,
      pixels: true,
    });
    return url ? { url } : undefined;
  }

  // An episode's own primary is a landscape still that crops badly into a poster.
  const url = getItemImageUrl(
    api,
    item,
    item.Type === "Episode" && useEpisodeImages ? "primary" : "seasonPoster",
    {
      width: TV_DISCOVERY_POSTER_WIDTH,
      height: TV_DISCOVERY_POSTER_HEIGHT,
      pixels: true,
    },
  );
  return url ? { url } : undefined;
}

function formatEpisodeNumber(item: BaseItemDto): string | undefined {
  const season = item.ParentIndexNumber;
  const episode = item.IndexNumber;

  if (season != null && episode != null) {
    return `S${season} • E${episode}`;
  }

  if (season != null) {
    return i18next.t("seerr.season_number", { season_number: season });
  }
  if (episode != null) {
    return i18next.t("item_card.episode_number", { episode_number: episode });
  }

  return undefined;
}

function getTVDiscoveryTitle(item: BaseItemDto): string {
  if (item.Type === "Episode") {
    const episodeNumber = formatEpisodeNumber(item);

    if (item.SeriesName && episodeNumber) {
      return `${item.SeriesName} - ${episodeNumber}`;
    }

    if (item.SeriesName) return item.SeriesName;
    if (episodeNumber) return episodeNumber;
    return item.Name || "";
  }

  return item.Name || "";
}

function getTVDiscoverySubtitle(item: BaseItemDto): string | undefined {
  if (item.Type === "Episode") return undefined;

  return item.ProductionYear ? String(item.ProductionYear) : item.Type;
}

function getTVDiscoveryRoute(item: BaseItemDto): string {
  const params = [
    `id=${encodeURIComponent(item.Id!)}`,
    `type=${encodeURIComponent(item.Type || "")}`,
  ];

  // A season opens as its series page, so the link names both.
  if (item.Type === "Season" && item.SeriesId) {
    params.push(`seriesId=${encodeURIComponent(item.SeriesId)}`);
    if (item.IndexNumber != null) {
      params.push(`seasonIndex=${item.IndexNumber}`);
    }
  }

  return `${ADAFIN_URL_SCHEME}://topshelf/item?${params.join("&")}`;
}

function getTVDiscoveryPlayRoute(item: BaseItemDto, route: string): string {
  // A container has no stream: Play opens its page rather than being a dead key.
  if (!isPlayableItem(item)) return route;

  return `${ADAFIN_URL_SCHEME}://topshelf/play?id=${encodeURIComponent(item.Id!)}`;
}

/** Only what the row is for: something begun, or a show's next episode. */
function getTVWatchNext(item: BaseItemDto): TVWatchNext | undefined {
  const position = item.UserData?.PlaybackPositionTicks ?? 0;
  const begun = position > 0;
  if (item.Type !== "Episode" && !(item.Type === "Movie" && begun)) {
    return undefined;
  }
  const lastPlayed = Date.parse(item.UserData?.LastPlayedDate ?? "");
  return {
    kind: begun ? "continue" : "next",
    positionMs: begun ? ticksToMs(position) : undefined,
    durationMs: item.RunTimeTicks ? ticksToMs(item.RunTimeTicks) : undefined,
    lastPlayedMs: Number.isNaN(lastPlayed) ? undefined : lastPlayed,
  };
}

/** Home's order as times: what has none, or a later one than its neighbour, goes just after it. */
function withWatchNextOrder(items: TVDiscoveryItem[]): TVDiscoveryItem[] {
  let previous = items.reduce(
    (latest, { watchNext }) => Math.max(latest, watchNext?.lastPlayedMs ?? 0),
    0,
  );
  if (previous === 0) return items;
  return items.map((item) => {
    if (!item.watchNext) return item;
    const own = item.watchNext.lastPlayedMs ?? previous;
    previous = Math.min(own, previous) - 1;
    return { ...item, watchNext: { ...item.watchNext, orderMs: previous } };
  });
}

function sectionFromItems(
  title: string,
  items: BaseItemDto[] | undefined,
  api: Api,
  shape: TVDiscoveryImageShape,
  useEpisodeImages: boolean,
): TVDiscoverySection | null {
  const payloadItems = (items || [])
    .filter((item) => item.Id && item.Name)
    .slice(0, TV_DISCOVERY_ITEM_LIMIT)
    .map((item) => {
      const image = getTVDiscoveryImage(item, api, shape, useEpisodeImages);
      const route = getTVDiscoveryRoute(item);
      return {
        id: item.Id!,
        itemType: item.Type || undefined,
        title: getTVDiscoveryTitle(item),
        subtitle: getTVDiscoverySubtitle(item),
        imageUrl: image?.url,
        route,
        playRoute: getTVDiscoveryPlayRoute(item, route),
        watchNext: getTVWatchNext(item),
      };
    });

  if (payloadItems.length === 0) return null;

  return {
    title,
    items: withWatchNextOrder(payloadItems),
  };
}

export function buildTVDiscoveryPayload({
  api,
  sections,
  imageShape,
  useEpisodeImages,
}: {
  api: Api | null | undefined;
  sections: Array<{ title: string; items: BaseItemDto[] | undefined }>;
  imageShape?: TVDiscoveryImageShape;
  useEpisodeImages?: boolean;
}): TVDiscoveryPayload | null {
  if (!api) return null;

  const shape: TVDiscoveryImageShape = imageShape ?? "poster";
  const episodeImages = useEpisodeImages ?? false;

  const payloadSections = sections
    .map((section) =>
      sectionFromItems(section.title, section.items, api, shape, episodeImages),
    )
    .filter((section): section is TVDiscoverySection => section !== null)
    .slice(0, TV_DISCOVERY_SECTION_LIMIT);

  if (payloadSections.length === 0) return null;

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    sections: payloadSections,
  };
}
