import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import type {
  MediaRequest,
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
  id: number | undefined;
  mediaType: MediaType | undefined;
  details: MovieDetails | TvDetails | undefined;
  mediaTitle: string;
  hasAdvancedRequestPermission: boolean;
  pendingRequest: MediaRequest | undefined;
  refetch: () => void;
}

/** Requesting the title or one of its seasons, and answering a pending request. */
export function useTVSeerrRequestActions({
  seerr,
  id,
  mediaType,
  details,
  mediaTitle,
  hasAdvancedRequestPermission,
  pendingRequest,
  refetch,
}: Options) {
  const { t } = useTranslation();
  const { seerrApi, requestMedia, refreshAfterRequest } = seerr;
  const { showRequestModal } = useTVRequestModal();
  const { showSeasonSelectModal } = useTVSeasonSelectModal();

  const handleApproveRequest = useCallback(async () => {
    if (!pendingRequest?.id) return;
    try {
      await seerrApi?.approveRequest(pendingRequest.id);
      toast.success(t("seerr.toasts.request_approved"));
      refetch();
      refreshAfterRequest();
    } catch (_error) {
      toast.error(t("seerr.toasts.failed_to_approve_request"));
    }
  }, [seerrApi, pendingRequest, refetch, refreshAfterRequest, t]);

  const handleDeclineRequest = useCallback(async () => {
    if (!pendingRequest?.id) return;
    try {
      await seerrApi?.declineRequest(pendingRequest.id);
      toast.success(t("seerr.toasts.request_declined"));
      refetch();
      refreshAfterRequest();
    } catch (_error) {
      toast.error(t("seerr.toasts.failed_to_decline_request"));
    }
  }, [seerrApi, pendingRequest, refetch, refreshAfterRequest, t]);

  // With the advanced permission the request modal picks server and profile
  // first; otherwise the request goes out as it is.
  const submitRequest = useCallback(
    (body: MediaRequestBody, requestTitle: string) => {
      if (hasAdvancedRequestPermission) {
        showRequestModal({
          requestBody: body,
          title: mediaTitle,
          id: id!,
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
      mediaTitle,
      id,
      refetch,
      requestMedia,
    ],
  );

  const handleRequest = useCallback(async () => {
    const body: MediaRequestBody = {
      mediaId: Number(id!),
      mediaType: mediaType!,
      tvdbId: details?.externalIds?.tvdbId ?? undefined,
      ...(mediaType === MediaType.TV && {
        seasons: (details as TvDetails)?.seasons
          ?.filter?.((s) => s.seasonNumber !== 0)
          ?.map?.((s) => s.seasonNumber),
      }),
    };
    submitRequest(body, mediaTitle);
  }, [details, id, mediaTitle, mediaType, submitRequest]);

  const handleOpenSeasonSelectModal = useCallback(() => {
    if (!details) return;
    showSeasonSelectModal({
      series: details as TvDetails,
      title: mediaTitle,
      mediaId: Number(id!),
      tvdbId: details?.externalIds?.tvdbId ?? undefined,
      hasAdvancedRequestPermission,
      onRequested: refetch,
    });
  }, [
    mediaTitle,
    id,
    details,
    hasAdvancedRequestPermission,
    refetch,
    showSeasonSelectModal,
  ]);

  // A season's own request, as the phone's "+" beside it (SeerrSeasons).
  const handleRequestSeason = useCallback(
    (seasonNumber: number) => {
      const body: MediaRequestBody = {
        mediaId: Number(id!),
        mediaType: MediaType.TV,
        tvdbId: details?.externalIds?.tvdbId ?? undefined,
        seasons: [seasonNumber],
      };
      submitRequest(
        body,
        `${mediaTitle}, ${
          seasonNumber === 0
            ? t("seerr.specials")
            : t("seerr.season_number", { season_number: seasonNumber })
        }`,
      );
    },
    [id, details, mediaTitle, submitRequest, t],
  );

  return {
    handleApproveRequest,
    handleDeclineRequest,
    handleRequest,
    handleOpenSeasonSelectModal,
    handleRequestSeason,
  };
}
