import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import type { RequestTarget } from "@/adafin/search/RequestSheet";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useSeerr } from "@/hooks/useSeerr";
import { canRequestTv } from "@/utils/seerr/requests";
import { seerrSeriesPageParams } from "@/utils/seerr/seriesRequest";

/**
 * What a library show asks Seerr for when it offers "Request more"
 * (upstream's library series button, #2406): the request sheet's target, or
 * undefined when there is no way to ask. Upstream's rule: Seerr is signed
 * in, the page is online with a connection, the user may request series,
 * and Jellyfin matched the show on TMDB, the id Seerr keys a series by.
 * Whether seasons are left is the sheet's to say, from Seerr's answer.
 */
export const useSeriesRequest = (
  item: BaseItemDto,
  offline: boolean,
): RequestTarget | undefined => {
  const { seerrApi, seerrUser } = useSeerr();
  const { isConnected } = useNetworkStatus();
  const permissions = seerrUser?.permissions ?? 0;

  return useMemo(() => {
    if (!seerrApi || offline || !isConnected) return undefined;
    if (!canRequestTv(permissions)) return undefined;
    const params = seerrSeriesPageParams({ item, posterSrc: "" });
    if (!params) return undefined;
    return {
      mediaType: params.mediaType,
      id: Number(params.id),
      title: params.mediaTitle,
      year: params.releaseYear || undefined,
      overview: item.Overview ?? undefined,
      libraryId: item.Id ?? undefined,
    };
  }, [seerrApi, offline, isConnected, permissions, item]);
};
