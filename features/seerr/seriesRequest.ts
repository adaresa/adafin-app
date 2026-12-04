import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type {
  MovieDetails,
  MovieResult,
  TvDetails,
  TvResult,
} from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";

export type SeerrDetailRouteParams = {
  mediaTitle: string;
  releaseYear: number;
  canRequest: string;
  posterSrc: string;
  mediaType: MediaType;
  autoRequest?: string;
} & Partial<MovieResult | TvResult | MovieDetails | TvDetails>;

export type SeerrSeriesPageParams = {
  id: string;
  mediaType: MediaType;
  mediaTitle: string;
  releaseYear: string;
  posterSrc: string;
  autoRequest: "true";
};

// Seerr keys a series by its TMDB id; without one there is nothing to request.
export const seerrSeriesPageParams = ({
  item,
  posterSrc,
}: {
  item: BaseItemDto;
  posterSrc: string;
}): SeerrSeriesPageParams | undefined => {
  if (item.Type !== "Series") return undefined;

  const tmdbId = item.ProviderIds?.Tmdb?.trim();
  // Zero is a valid regex hit but never a TMDB series; the page would 404.
  if (!tmdbId || !/^[1-9]\d*$/.test(tmdbId)) return undefined;

  return {
    id: tmdbId,
    mediaType: MediaType.TV,
    mediaTitle: item.Name ?? "",
    releaseYear: item.ProductionYear?.toString() ?? "",
    posterSrc,
    autoRequest: "true",
  };
};
