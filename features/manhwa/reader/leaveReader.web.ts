import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import type { leaveReader as leaveOnPhone } from "./leaveReader";

// The router puts Home under a page opened by its address or reloaded: Back
// would leave for Home, not for the series.
// Asked of the browser: this file loads with the first reader, when the
// address is a reader's however it was opened.
let byAddress = performance
  .getEntriesByType("navigation")
  .some(({ name }) => new URL(name).pathname.includes("/manhwa-reader/"));

export const leaveReader: typeof leaveOnPhone = (router, seriesId) => {
  if (seriesId && (byAddress || !router.canGoBack())) {
    router.replace(manhwaSeriesHref(seriesId));
  } else router.back();
  byAddress = false;
};
