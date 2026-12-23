import { useQuery } from "@tanstack/react-query";
import {
  SEERR_CARD_BACKDROP_SIZE,
  SEERR_DOWNLOAD_REFRESH_MS,
} from "@/constants/Seerr";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import {
  downloadProgress,
  requestDownloads,
} from "@/features/seerr/requestCard";
import { type MediaRequest, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrTitleDetails } from "@/features/seerr/useSeerrDiscoverData";

export const useSeerrRequestCard = (request: MediaRequest) => {
  const { seerrApi, seerrUser, getTitle } = useSeerr();
  const mediaType = request.media?.mediaType ?? request.type;
  const tmdbId = request.media?.tmdbId;

  const { data: details } = useSeerrTitleDetails(mediaType, tmdbId);

  // Polled only while a download runs; the list brings the rest on each visit.
  const downloading = requestDownloads(request).length > 0;
  const { data: refreshed } = useQuery({
    queryKey: ["seerr", "requests", mediaType, request.id],
    queryFn: async () => seerrApi?.getRequest(request.id),
    enabled: !!seerrApi && downloading,
    refetchInterval: (query) =>
      requestDownloads(query.state.data ?? request).length > 0
        ? SEERR_DOWNLOAD_REFRESH_MS
        : false,
  });

  // A disabled query still answers from the persisted cache; the list's is newer.
  const current = (downloading && refreshed) || request;
  const [running] = requestDownloads(current);
  const mayName = hasPermission(
    [Permission.MANAGE_REQUESTS, Permission.REQUEST_VIEW],
    seerrUser?.permissions ?? 0,
    { type: "or" },
  );
  const backdrop = details?.backdropPath;

  return {
    details,
    current,
    mediaType,
    /** How far a running download is, from 0 to 1. */
    download: running ? downloadProgress(running) / 100 : undefined,
    requester: mayName ? current.requestedBy?.displayName : undefined,
    seasons:
      mediaType === MediaType.TV
        ? (current.seasons ?? [])
            .map((season) => season.seasonNumber)
            .sort((a, b) => a - b)
        : [],
    title: getTitle(details),
    imageUrl: backdrop
      ? seerrApi?.imageProxy(backdrop, SEERR_CARD_BACKDROP_SIZE)
      : undefined,
  };
};
