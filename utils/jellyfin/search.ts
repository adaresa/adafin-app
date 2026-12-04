import type { Api } from "@jellyfin/sdk";
import {
  type BaseItemDto,
  type BaseItemDtoQueryResult,
  type BaseItemKind,
  ItemFields,
  PersonKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  getLibraryApi,
  getPersonApi,
  getStudioApi,
} from "@jellyfin/sdk/lib/utils/api";
import sortBy from "lodash/sortBy";
import {
  SEARCH_EXCLUDED_PERSON_TYPES,
  SEARCH_PEOPLE_FETCH_LIMIT,
  SEARCH_PEOPLE_WIDE_FETCH_LIMIT,
  SEARCH_RESULT_LIMIT,
} from "@/constants/Search";
import { isAbortLikeError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import { honoursExcludedPersonTypes } from "./serverVersion";

/** What a studio's page lists, so what a studio must have to be found. */
const STUDIO_ITEM_TYPES: BaseItemKind[] = ["Movie", "Series"];

type SearchRequest = {
  api?: Api | null;
  userId?: string;
  query: string;
  signal?: AbortSignal;
};

/** A failed section shows empty, so it is logged here; aborts stay quiet. */
const emptyOnFailure = async (
  message: string,
  request: () => Promise<BaseItemDto[]>,
): Promise<BaseItemDto[]> => {
  try {
    return await request();
  } catch (error) {
    if (!isAbortLikeError(error)) {
      writeErrorLog(message, error);
    }
    return [];
  }
};

/**
 * Exact name, then prefix, then a later word's prefix, then the rest; the
 * Persons API does not rank. Stable, so ties keep the server's order.
 */
export const rankByName = (
  items: BaseItemDto[],
  query: string,
): BaseItemDto[] => {
  const wanted = query.trim().toLowerCase();
  return sortBy(items, (item) => {
    const name = (item.Name ?? "").toLowerCase();
    if (name === wanted) return 0;
    if (name.startsWith(wanted)) return 1;
    if (name.includes(` ${wanted}`)) return 2;
    return 3;
  });
};

/**
 * For a server that ignores the exclusion. Jellyfin 12 is asked to exclude
 * instead: an include list would drop types this SDK does not know.
 */
const NON_MUSICIAN_PERSON_TYPES = Object.values(PersonKind).filter(
  (kind) => !SEARCH_EXCLUDED_PERSON_TYPES.includes(kind),
);

/** Through the Persons API: `/Items` cannot filter out musicians. */
export const searchPeople = ({
  api,
  userId,
  query,
  serverVersion,
  signal,
}: SearchRequest & {
  serverVersion?: string | null;
}): Promise<BaseItemDto[]> => {
  if (!api || !query) return Promise.resolve([]);

  const fetchPeople = async (limit: number): Promise<BaseItemDto[]> => {
    const response = await getPersonApi(api).getPersons(
      {
        searchTerm: query,
        limit,
        userId,
        // For the sort by date added.
        fields: [ItemFields.DateCreated],
        // Never both: 10.11 would then keep no one, see serverVersion.ts.
        ...(honoursExcludedPersonTypes(serverVersion)
          ? { excludePersonTypes: SEARCH_EXCLUDED_PERSON_TYPES }
          : { personTypes: NON_MUSICIAN_PERSON_TYPES }),
      },
      { signal },
    );
    return response.data.Items ?? [];
  };

  return emptyOnFailure("People search request failed", async () => {
    let people = await fetchPeople(SEARCH_PEOPLE_FETCH_LIMIT);
    // A full page was cut off alphabetically, so the best match may be
    // missing: ask wider before ranking.
    if (people.length >= SEARCH_PEOPLE_FETCH_LIMIT) {
      people = await fetchPeople(SEARCH_PEOPLE_WIDE_FETCH_LIMIT);
    }
    return rankByName(people, query).slice(0, SEARCH_RESULT_LIMIT);
  });
};

/** Movie and series studios only: record labels' pages would be empty. */
export const searchStudios = ({
  api,
  userId,
  query,
  signal,
}: SearchRequest): Promise<BaseItemDto[]> => {
  if (!api || !query) return Promise.resolve([]);

  return emptyOnFailure("Studio search request failed", async () => {
    const response = await getStudioApi(api).getStudios(
      {
        searchTerm: query,
        limit: SEARCH_RESULT_LIMIT,
        userId,
        includeItemTypes: STUDIO_ITEM_TYPES,
        // For the sort by date added.
        fields: [ItemFields.DateCreated],
        enableTotalRecordCount: false,
      },
      { signal },
    );
    return response.data.Items ?? [];
  });
};

export const getStudioItems = async ({
  api,
  userId,
  studioId,
  startIndex,
  limit,
  signal,
}: {
  api: Api;
  userId?: string;
  studioId: string;
  startIndex: number;
  limit: number;
  signal?: AbortSignal;
}): Promise<BaseItemDtoQueryResult> => {
  const response = await getLibraryApi(api).getItems(
    {
      userId,
      studioIds: [studioId],
      includeItemTypes: STUDIO_ITEM_TYPES,
      recursive: true,
      // Or a server that groups movies into collections lists the box sets.
      collapseBoxSetItems: false,
      sortBy: ["SortName"],
      sortOrder: ["Ascending"],
      fields: ["PrimaryImageAspectRatio"],
      startIndex,
      limit,
    },
    { signal },
  );
  return response.data;
};

/**
 * The next page's start, or undefined at the end. An empty page ends the list
 * whatever the total says, or a wrong count would page forever.
 */
export const nextStartIndex = (
  pages: (BaseItemDtoQueryResult | null | undefined)[],
): number | undefined => {
  const lastPage = pages[pages.length - 1];
  if (!lastPage?.Items?.length) return undefined;

  const loaded = pages.reduce(
    (count, page) => count + (page?.Items?.length ?? 0),
    0,
  );
  return loaded < (lastPage.TotalRecordCount ?? 0) ? loaded : undefined;
};
