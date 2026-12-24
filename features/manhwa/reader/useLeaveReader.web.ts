import { useCallback, useEffect } from "react";
import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import useRouter from "@/hooks/useAppRouter";
import type { useLeaveReader as usePhoneLeaveReader } from "./useLeaveReader";

const isReader = (pathname: string) => pathname.includes("/manhwa-reader/");

// The router puts Home under a page opened by its address or reloaded: Back
// would leave for Home, not for the series.
// Asked of the browser: this file loads with the first reader, when the
// address is a reader's however it was opened.
let byAddress = performance
  .getEntriesByType("navigation")
  .some(({ name }) => isReader(new URL(name).pathname));

export const useLeaveReader: typeof usePhoneLeaveReader = (seriesId) => {
  const router = useRouter();
  useEffect(
    () => () => {
      // Left, by the browser's own Back too. Between chapters the address is
      // still a reader's.
      if (!isReader(window.location.pathname)) byAddress = false;
    },
    [],
  );
  return useCallback(() => {
    if (seriesId && (byAddress || !router.canGoBack())) {
      router.replace(manhwaSeriesHref(seriesId));
    } else router.back();
    byAddress = false;
  }, [router, seriesId]);
};
