import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import { toast } from "sonner-native";
import { cancellableRequests } from "@/features/search/requestStatus";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import type {
  MediaRequest,
  MediaType,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { MediaRequestStatus } from "@/features/seerr/types";
import { useCancelRequests } from "@/features/seerr/useCancelRequests";
import type { useSeerr } from "@/features/seerr/useSeerr";
import { useTVIssueModal } from "@/hooks/useTVIssueModal";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";

type Row = TVOptionItem<() => void>;

/** What a Seerr title offers besides asking for it; undefined with nothing to offer. */
export function useTVSeerrMore({
  seerr,
  tmdbId,
  mediaType,
  details,
  title,
}: {
  seerr: ReturnType<typeof useSeerr>;
  tmdbId: number;
  mediaType: MediaType;
  details: MovieDetails | TvDetails | undefined;
  title: string;
}): (() => void) | undefined {
  const { t } = useTranslation();
  const { seerrApi, seerrUser, refreshAfterRequest } = seerr;
  const { showOptions } = useTVOptionModal();
  const { showIssueModal } = useTVIssueModal();
  const { cancel } = useCancelRequests({ mediaType, tmdbId });

  const media = details?.mediaInfo;
  const rows: Row[] = [];

  const pending = media?.requests?.find(
    (request: MediaRequest) => request.status === MediaRequestStatus.PENDING,
  );
  const canManage =
    !!seerrUser &&
    hasPermission(Permission.MANAGE_REQUESTS, seerrUser.permissions);
  if (canManage && pending) {
    const { requestedBy } = pending;
    const answer = async (approve: boolean) => {
      try {
        await (approve
          ? seerrApi?.approveRequest(pending.id)
          : seerrApi?.declineRequest(pending.id));
        toast.success(
          approve
            ? t("seerr.toasts.request_approved")
            : t("seerr.toasts.request_declined"),
        );
        await refreshAfterRequest({ mediaType, mediaId: tmdbId });
      } catch {
        toast.error(
          approve
            ? t("seerr.toasts.failed_to_approve_request")
            : t("seerr.toasts.failed_to_decline_request"),
        );
      }
    };
    rows.push(
      {
        section: t("seerr.requested_by", {
          user:
            requestedBy?.displayName ||
            requestedBy?.username ||
            requestedBy?.jellyfinUsername ||
            t("seerr.unknown_user"),
        }),
        label: t("seerr.approve"),
        icon: "check",
        selected: false,
        value: () => void answer(true),
      },
      {
        label: t("seerr.decline"),
        icon: "close",
        selected: false,
        value: () => void answer(false),
      },
    );
  }

  const own = cancellableRequests(media, seerrUser?.id);
  if (own.length > 0) {
    rows.push({
      label: t("adafin.search.cancel_request"),
      icon: "remove",
      selected: false,
      value: () => {},
      // Asked first, on a page of its own.
      page: {
        title: t("adafin.search.cancel_request_title"),
        options: [
          {
            label: t("adafin.search.cancel_request"),
            selected: false,
            value: () =>
              void cancel(own).then((problem) => {
                if (problem) toast.error(problem);
              }),
          },
        ],
        onSelect: (choose: () => void) => choose(),
      },
    });
  }

  const trailer = details?.relatedVideos?.find(
    (video) => video.type === "Trailer",
  )?.url;
  // Helps to decide on a request; what is here can be watched.
  if (trailer && !media?.jellyfinMediaId) {
    rows.push({
      label: t("adafin.detail.menu.trailer"),
      icon: "trailer",
      selected: false,
      value: () => {
        Linking.openURL(trailer).catch(() =>
          toast.error(t("common.no_trailer_available")),
        );
      },
    });
  }

  if (media?.jellyfinMediaId) {
    rows.push({
      label: t("seerr.report_issue_button"),
      icon: "issue",
      selected: false,
      value: () => showIssueModal({ title, mediaId: media.id }),
    });
  }

  if (rows.length === 0) return undefined;
  return () =>
    showOptions<() => void>({
      title,
      options: rows,
      onSelect: (choose) => choose(),
      // The issue panel is a route, which this one's would swallow.
      deferApplyUntilDismissed: true,
    });
}
