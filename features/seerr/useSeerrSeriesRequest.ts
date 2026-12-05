import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { Dimensions, Platform } from "react-native";
import { SEERR_DETAIL_POSTER_WIDTH } from "@/constants/Seerr";
import { TV_DETAIL_POSTER_WIDTH_RATIO } from "@/constants/TVDetailLayout";
import { seerrTabGroupOrHome } from "@/features/seerr/navigation";
import { canRequestTv } from "@/features/seerr/requests";
import { seerrSeriesPageParams } from "@/features/seerr/seriesRequest";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

export const useSeerrSeriesRequest = (
  item: BaseItemDto,
): (() => void) | undefined => {
  const { seerrApi, seerrUser } = useSeerr();
  const api = useAtomValue(apiAtom);
  const isOffline = useOfflineMode();
  // Offline mode is a route flag: the Seerr page could never load offline.
  const { isConnected } = useNetworkStatus();
  const router = useRouter();
  const segments = useSegments();
  const from = seerrTabGroupOrHome(segments as string[]);

  return useMemo(() => {
    if (!seerrApi || isOffline || !isConnected) return undefined;
    if (!canRequestTv(seerrUser?.permissions ?? 0)) return undefined;

    const baseParams = seerrSeriesPageParams({
      item,
      posterSrc: "",
    });
    if (!baseParams) return undefined;

    return () => {
      let posterWidth = SEERR_DETAIL_POSTER_WIDTH;
      if (Platform.isTV) {
        // biome-ignore lint/plugin/no-dimensions-window-in-ui: read current window width when this event handler runs
        const windowWidth = Dimensions.get("window").width;
        posterWidth = Math.round(windowWidth * TV_DETAIL_POSTER_WIDTH_RATIO);
      }
      const posterSrc =
        getItemImageUrl(api, item, "poster", { width: posterWidth }) ?? "";

      router.push({
        pathname: `/(auth)/(tabs)/${from}/seerr/page`,
        params: { ...baseParams, posterSrc },
      });
    };
  }, [seerrApi, seerrUser, isOffline, isConnected, item, api, router, from]);
};
