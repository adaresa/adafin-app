import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import type useRouter from "@/hooks/useAppRouter";

type Router = ReturnType<typeof useRouter>;

export const leaveReader = (router: Router, seriesId: string) => {
  if (router.canGoBack()) router.back();
  // Opened by a link, with no page before it.
  else if (seriesId) router.replace(manhwaSeriesHref(seriesId));
};
