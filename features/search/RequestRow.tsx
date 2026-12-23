import { useTranslation } from "react-i18next";
import { aspect } from "@/design/space";
import { nextRelease, releaseLabel } from "@/features/seerr/release";
import {
  requestDownloads,
  summarizeDownloads,
} from "@/features/seerr/requestCard";
import {
  type MediaRequest,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import {
  episodePositionSpoken,
  mediaLabel,
  spoken,
} from "@/utils/media/format";
import { SEERR_POSTER_SIZE } from "@/utils/media/fromSeerr";
import { requestTitle } from "./myRequests";
import type { RequestTarget } from "./RequestSheet";
import { ResultRow } from "./ResultRow";
import { downloadTimeLeft, downloadWhere } from "./requestProgress";
import { followsDownload, requestRowState } from "./requestStatus";
import { StatusPill } from "./StatusPill";
import { useSeerrDetails } from "./useSearchData";

export function RequestRow({
  request,
  onOpen,
}: {
  request: MediaRequest;
  onOpen: (target: RequestTarget) => void;
}) {
  const { t, i18n } = useTranslation();
  const { seerrApi, seerrRegion } = useSeerr();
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
  const asked =
    isTv && seasons.length > 0
      ? t("adafin.search.request_seasons", {
          count: seasons.length,
          seasons: seasons.join(", "),
        })
      : [kind, year].filter(Boolean).join(" · ");
  const state = requestRowState(request);
  const download = followsDownload(state)
    ? summarizeDownloads(requestDownloads(request))
    : undefined;
  // A film that is here has come out; a show's next episode may not have.
  const release =
    followsDownload(state) || (isTv && state === "available")
      ? nextRelease(data, which.mediaType, { region: seerrRegion, seasons })
      : undefined;
  const news = download
    ? downloadTimeLeft(t, download)
    : release && releaseLabel(t, release, { locale: i18n?.language });
  const place = download
    ? (downloadWhere(t, download) ?? (isTv ? asked : kind))
    : undefined;
  const detail = download
    ? [place, news].filter(Boolean).join(" · ")
    : (news ?? asked);
  // The words say it better when all of it is here, and a date says more than
  // "Approved". One still waiting for approval has that to say first.
  const pill = download
    ? download.percent < 100
    : !release || state === "requested";
  const posterPath = data?.posterPath;
  return (
    <ResultRow
      title={name || "…"}
      detail={detail}
      icon={isTv ? "show" : "movie"}
      progress={download ? download.percent / 100 : undefined}
      image={{
        uri: posterPath
          ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
          : undefined,
        aspect: aspect.poster,
        fit: "fill",
      }}
      trailing={
        pill ? (
          <StatusPill
            state={state}
            label={
              download &&
              t("adafin.search.percent", { percent: download.percent })
            }
            tone={download ? "progress" : undefined}
          />
        ) : null
      }
      onPress={() =>
        onOpen({
          mediaType: which.mediaType,
          id: which.tmdbId,
          requestId: request.id,
          title: name,
          posterPath,
          year: Number.isFinite(Number(year)) ? year : undefined,
          overview: data?.overview,
        })
      }
      accessibilityLabel={spoken(
        name,
        kind,
        download?.episode
          ? episodePositionSpoken(
              t,
              download.episode.season,
              download.episode.episode,
            )
          : isTv && seasons.length > 0
            ? asked
            : undefined,
        download
          ? t("adafin.search.percent_downloaded", { percent: download.percent })
          : t(`adafin.search.status.${state}`),
        news,
      )}
    />
  );
}
