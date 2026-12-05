import uniqBy from "lodash/uniqBy";
import { SEERR_SEARCH_PAGES } from "@/constants/Seerr";
import type { SeerrApi } from "@/features/seerr/useSeerr";

type SearchResult = Awaited<ReturnType<SeerrApi["search"]>>["results"][number];

// Reserved characters encodeURIComponent leaves; Seerr's validator refuses them.
const EXTRA_ENCODES: [RegExp, string][] = [
  [/\(/g, "%28"],
  [/\)/g, "%29"],
  [/!/g, "%21"],
  [/\*/g, "%2A"],
  [/'/g, "%27"],
];

// Axios writes a space as "+", which Seerr refuses (400); iOS sends an
// apostrophe raw, refused too, where browsers and OkHttp encode it.
export const seerrQueryString = (
  params: Record<string, string | number>,
): string =>
  Object.entries(params)
    .map(
      ([key, value]) =>
        `${key}=${EXTRA_ENCODES.reduce(
          (encoded, [reserved, code]) => encoded.replace(reserved, code),
          encodeURIComponent(String(value)),
        )}`,
    )
    .join("&");

// The text goes out as typed: URLSearchParams would read "dune" as "dune=".
export const searchSeerr = async (
  api: Pick<SeerrApi, "search"> | undefined,
  text: string,
): Promise<SearchResult[]> => {
  if (!api) return [];

  const first = await api.search({ query: text, page: 1 });
  const last = Math.min(SEERR_SEARCH_PAGES, first?.totalPages ?? 1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, last - 1) }, (_, index) =>
      api.search({ query: text, page: index + 2 }),
    ),
  );

  return uniqBy(
    [first, ...rest].flatMap((page) => page?.results ?? []),
    "id",
  );
};

export const nextResultsPage = (
  last: { page: number; totalPages: number } | undefined,
): number | undefined =>
  last && last.page < last.totalPages ? last.page + 1 : undefined;
