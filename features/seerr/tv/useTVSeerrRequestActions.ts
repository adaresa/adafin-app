import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type {
  MediaRequestBody,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";
import type { useSeerr } from "@/features/seerr/useSeerr";
import { useTVRequestModal } from "@/hooks/useTVRequestModal";
import { useTVSeasonSelectModal } from "@/hooks/useTVSeasonSelectModal";

interface Options {
  seerr: ReturnType<typeof useSeerr>;
  tmdbId: number;
  mediaType: MediaType;
  details: MovieDetails | TvDetails | undefined;
  title: string;
  hasAdvancedRequestPermission: boolean;
  refetch: () => void;
}

export function useTVSeerrRequestActions({
  seerr,
  tmdbId,
  mediaType,
  details,
  title,
  hasAdvancedRequestPermission,
  refetch,
}: Options) {
  const { t } = useTranslation();
  const { requestMedia } = seerr;
  const { showRequestModal } = useTVRequestModal();
  const { showSeasonSelectModal } = useTVSeasonSelectModal();
  const tvdbId = details?.externalIds?.tvdbId ?? undefined;

  // With the advanced permission the request panel offers server choices
  // first; otherwise the request goes out as it is.
  const submit = useCallback(
    (body: MediaRequestBody, requestTitle: string) => {
      if (hasAdvancedRequestPermission) {
        showRequestModal({
          requestBody: body,
          title,
          id: tmdbId,
          mediaType: body.mediaType,
          onRequested: refetch,
        });
        return;
      }
      requestMedia(requestTitle, body, refetch);
    },
    [
      hasAdvancedRequestPermission,
      showRequestModal,
      title,
      tmdbId,
      refetch,
      requestMedia,
    ],
  );

  /** A film goes out as it is; a show picks its seasons first. */
  const request = useCallback(() => {
    if (!details) return;
    if (mediaType === MediaType.TV) {
      showSeasonSelectModal({
        series: details as TvDetails,
        title,
        mediaId: tmdbId,
        tvdbId,
        hasAdvancedRequestPermission,
        onRequested: refetch,
      });
      return;
    }
    submit({ mediaId: tmdbId, mediaType, tvdbId }, title);
  }, [
    details,
    mediaType,
    showSeasonSelectModal,
    title,
    tmdbId,
    tvdbId,
    hasAdvancedRequestPermission,
    refetch,
    submit,
  ]);

  // A season's own request, as the phone's beside it (SeerrSeasons).
  const requestSeason = useCallback(
    (seasonNumber: number) => {
      const season =
        seasonNumber === 0
          ? t("seerr.specials")
          : t("seerr.season_number", { season_number: seasonNumber });
      submit(
        {
          mediaId: tmdbId,
          mediaType: MediaType.TV,
          tvdbId,
          seasons: [seasonNumber],
        },
        `${title}, ${season}`,
      );
    },
    [tmdbId, tvdbId, title, submit, t],
  );

  return { request, requestSeason };
}
