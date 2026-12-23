import { useQuery } from "@tanstack/react-query";
import { genresOf } from "@/features/seerr/sliders";
import {
  type DiscoverSlider,
  DiscoverSliderType,
  MediaType,
} from "@/features/seerr/types";
import { Endpoints, useSeerr } from "@/features/seerr/useSeerr";

export const useSeerrRecentRequests = () => {
  const { seerrApi } = useSeerr();
  return useQuery({
    queryKey: ["seerr", "recent_requests"],
    queryFn: async () => seerrApi?.requests(),
    enabled: !!seerrApi,
    refetchOnMount: true,
    staleTime: 0,
  });
};

export const useSeerrTitleDetails = (
  mediaType: string | undefined,
  tmdbId: number | undefined,
) => {
  const { seerrApi } = useSeerr();
  return useQuery({
    queryKey: ["seerr", "detail", mediaType, tmdbId],
    queryFn: async () =>
      mediaType === MediaType.MOVIE
        ? seerrApi?.movieDetails(tmdbId!)
        : seerrApi?.tvDetails(tmdbId!),
    enabled: !!seerrApi && tmdbId !== undefined,
  });
};

export const useSeerrGenreSliders = (slide: DiscoverSlider) => {
  const { seerrApi } = useSeerr();
  return useQuery({
    queryKey: ["seerr", "discover", slide.type, slide.id],
    queryFn: async () =>
      seerrApi?.getGenreSliders(
        slide.type === DiscoverSliderType.MOVIE_GENRES
          ? Endpoints.MOVIE
          : Endpoints.TV,
      ),
    // genresOf again: the persisted answer may predate the client's check.
    select: genresOf,
    enabled: !!seerrApi,
  });
};
