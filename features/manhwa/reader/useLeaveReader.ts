import { useCallback } from "react";
import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import useRouter from "@/hooks/useAppRouter";

/** Back to the page the reader was opened from, or to its series. */
export const useLeaveReader = (seriesId: string) => {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    // Opened by a link, with no page before it.
    else if (seriesId) router.replace(manhwaSeriesHref(seriesId));
  }, [router, seriesId]);
};
