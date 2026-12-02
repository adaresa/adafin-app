import { useTranslation } from "react-i18next";
import { mediaLabel, spoken } from "@/adafin/media/format";
import { SEERR_POSTER_SIZE } from "@/adafin/media/fromSeerr";
import { aspect } from "@/design/space";
import {
  type MediaRequest,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import type { RequestTarget } from "./RequestSheet";
import { ResultRow } from "./ResultRow";
import { requestRowState } from "./requestStatus";
import { StatusPill } from "./StatusPill";
import { useSeerrDetails } from "./useSearchData";

/** The film's or show's TMDB id and kind a request is for. */
export const requestTitle = (
  request: MediaRequest,
): { mediaType: MediaType; tmdbId: number } | undefined => {
  const tmdbId = request.media?.tmdbId;
  const mediaType = request.type ?? request.media?.mediaType;
  if (typeof tmdbId !== "number" || !mediaType) return undefined;
  return { mediaType, tmdbId };
};

/**
 * One of the user's requests (mockup A, Your requests): the poster and
 * title, read from the title's details as Seerr's own request card does
 * (a request carries only the TMDB id), the seasons asked for, and its
 * state. A tap opens the request sheet.
 */
export function RequestRow({
  request,
  onOpen,
}: {
  request: MediaRequest;
  onOpen: (target: RequestTarget) => void;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const which = requestTitle(request);
  const { data } = useSeerrDetails(which?.mediaType, which?.tmdbId);
  if (!which) return null;
  const isTv = which.mediaType === MediaType.TV;
  const name =
    (isTv ? (data as TvDetails)?.name : (data as MovieDetails)?.title) ?? "";
  const date = isTv
    ? (data as TvDetails | undefined)?.firstAirDate
    : (data as MovieDetails | undefined)?.releaseDate;
  const year = date ? String(new Date(date).getFullYear()) : undefined;
  const seasons = (request.seasons ?? [])
    .map((season) => season.seasonNumber)
    .sort((a, b) => a - b);
  const kind = mediaLabel(t, isTv ? "show" : "movie");
  const detail =
    isTv && seasons.length > 0
      ? t("adafin.search.request_seasons", {
          count: seasons.length,
          seasons: seasons.join(", "),
        })
      : [kind, year].filter(Boolean).join(" · ");
  const state = requestRowState(request);
  const posterPath = data?.posterPath;
  return (
    <ResultRow
      title={name || "…"}
      detail={detail}
      icon={isTv ? "show" : "movie"}
      image={{
        uri: posterPath
          ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
          : undefined,
        aspect: aspect.poster,
        fit: "fill",
      }}
      trailing={<StatusPill state={state} />}
      onPress={() =>
        onOpen({
          mediaType: which.mediaType,
          id: which.tmdbId,
          title: name,
          posterPath,
          year: Number.isFinite(Number(year)) ? year : undefined,
          overview: data?.overview,
        })
      }
      accessibilityLabel={spoken(
        name,
        kind,
        isTv && seasons.length > 0 ? detail : undefined,
        t(`adafin.search.status.${state}`),
      )}
    />
  );
}
