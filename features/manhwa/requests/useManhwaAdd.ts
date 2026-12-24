import { useTranslation } from "react-i18next";
import { MANHWA_REQUESTS_MIN_QUERY } from "@/constants/Manhwa";
import type { RequestableTitle } from "./api";
import { statusLabel } from "./ManhwaSearchSections";
import {
  searchable,
  useCover,
  useManhwaRequests,
  useManhwaSearch,
  useStanding,
} from "./queries";
import { requestProblem } from "./state";

const detailOf = (title: RequestableTitle) =>
  [title.author, title.genres.slice(0, 2).join(", ")]
    .filter(Boolean)
    .join(" · ");

/** The catalogue's answer to the search text: what can be asked for, and how the search goes. */
export function useManhwaAdd(query: string) {
  const { t } = useTranslation();
  const { on, connecting } = useManhwaRequests();
  const long = searchable(query);
  const search = useManhwaSearch(query, true);
  const standingOf = useStanding();
  const cover = useCover();
  const listing = on && long ? search.data : undefined;
  const items = listing?.items ?? [];
  const searching =
    listing?.loading ||
    search.isPlaceholderData ||
    (search.isPending && search.isFetching);
  // Each poll appends what the catalogue found since; while some of it is
  // still searching, that shows below the results.
  const sources =
    listing?.loading && !search.isPlaceholderData && !search.stalled
      ? listing.sources
      : [];
  const stillSearching = sources.some((state) => state === "loading");
  const message = !on
    ? connecting
      ? t("adafin.manhwa_requests.searching")
      : t("adafin.manhwa_requests.search_problem.unavailable")
    : !long
      ? t("adafin.manhwa_requests.min_query", {
          min: MANHWA_REQUESTS_MIN_QUERY,
        })
      : search.isError
        ? t(
            `adafin.manhwa_requests.search_problem.${requestProblem(search.error)}`,
          )
        : search.stalled || (listing?.unavailable && items.length === 0)
          ? t("adafin.manhwa_requests.search_problem.unavailable")
          : stillSearching
            ? undefined
            : searching
              ? t("adafin.manhwa_requests.searching")
              : items.length === 0
                ? t("adafin.manhwa_requests.no_results", { query })
                : undefined;

  return {
    rows: items.map((title) => {
      const standing = standingOf(title);
      return {
        title,
        standing,
        status: statusLabel(t, standing),
        detail: detailOf(title),
        cover: cover(title.id),
      };
    }),
    /** Why there is nothing, or nothing yet. */
    message,
    /** One state for each part still being searched; none once it is over. */
    progress: message === undefined && stillSearching ? sources : [],
  };
}
