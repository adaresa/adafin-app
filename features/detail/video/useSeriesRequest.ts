import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import type { RequestTarget } from "@/features/search/RequestSheet";
import { canRequestTv } from "@/features/seerr/requests";
import { seerrSeriesPageParams } from "@/features/seerr/seriesRequest";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

// The request sheet's target, or undefined without Seerr signed in, a connection, a user
// who may request series, or the show's TMDB id. Whether seasons are left is the sheet's call.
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
