import type { Api } from "@jellyfin/sdk";
import {
  type BaseItemDto,
  type BaseItemKind,
  ItemFields,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import axios from "axios";
import { SEARCH_RESULT_LIMIT } from "@/constants/Search";
import type { Settings } from "@/utils/atoms/settings";
import { getIntegrationHeaders } from "@/utils/customHeaders";
import { isAbortLikeError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import { createStreamystatsApi } from "@/utils/streamystats";

export interface TVSearchArgs {
  api: Api | null;
  userId: string | undefined;
  query: string;
  types: BaseItemKind[];
  signal?: AbortSignal;
}

const jellyfinSearch = async (
  api: Api,
  { userId, query, types, signal }: Omit<TVSearchArgs, "api">,
): Promise<BaseItemDto[]> => {
  const searchApi = await getLibraryApi(api).getItems(
    {
      searchTerm: query,
      limit: SEARCH_RESULT_LIMIT,
      includeItemTypes: types,
      recursive: true,
      userId,
      fields: [ItemFields.DateCreated],
    },
    { signal },
  );
  return (searchApi.data.Items as BaseItemDto[]) || [];
};

const itemsByIds = async (
  api: Api,
  ids: string[],
  signal: AbortSignal | undefined,
): Promise<BaseItemDto[]> => {
  const response = await getLibraryApi(api).getItems(
    {
      ids,
      enableImageTypes: ["Primary", "Backdrop", "Thumb"],
      fields: [ItemFields.DateCreated],
    },
    { signal },
  );
  return (response.data.Items as BaseItemDto[]) || [];
};

export const searchWithEngine = async (
  args: TVSearchArgs,
  settings: Settings | null | undefined,
  searchEngine: Settings["searchEngine"],
): Promise<BaseItemDto[]> => {
  const { api, query, types, signal } = args;
  if (!api || !query) {
    return [];
  }

  try {
    if (searchEngine === "Jellyfin") {
      return await jellyfinSearch(api, args);
    }

    if (searchEngine === "Streamystats") {
      if (!settings?.streamyStatsServerUrl || !api.accessToken) {
        return [];
      }

      const streamyStatsApi = createStreamystatsApi({
        serverUrl: settings.streamyStatsServerUrl,
        jellyfinToken: api.accessToken,
      });

      const typeMap: Record<BaseItemKind, string> = {
        Movie: "movies",
        Series: "series",
        Episode: "episodes",
        Person: "actors",
        BoxSet: "movies",
        Audio: "audio",
      } as Record<BaseItemKind, string>;

      const searchType = types.length === 1 ? typeMap[types[0]] : "media";
      const response = await streamyStatsApi.searchIds(
        query,
        searchType as "movies" | "series" | "episodes" | "actors" | "media",
        SEARCH_RESULT_LIMIT,
        signal,
      );

      // searchIds answers with every list, empty when the server's body has none.
      const allIds: string[] = [
        ...response.data.movies,
        ...response.data.series,
        ...response.data.episodes,
        ...response.data.actors,
        ...response.data.audio,
      ];

      if (!allIds.length) {
        return [];
      }

      return await itemsByIds(api, allIds, signal);
    }

    if (!settings?.marlinServerUrl) {
      return [];
    }

    const url = `${settings.marlinServerUrl}/search?q=${encodeURIComponent(query)}&includeItemTypes=${types
      .map((type) => encodeURIComponent(type))
      .join("&includeItemTypes=")}`;

    const response1 = await axios.get(url, {
      signal,
      headers: getIntegrationHeaders("marlin"),
    });

    const ids = response1.data.ids;

    if (!ids?.length) {
      return [];
    }

    return await itemsByIds(api, ids, signal);
  } catch (error) {
    // Anything but an abort would otherwise render as "no results" with no trace.
    if (!isAbortLikeError(error)) {
      writeErrorLog("Search request failed", error);
    }
    return [];
  }
};

export const searchMusic = async (
  args: TVSearchArgs,
): Promise<BaseItemDto[]> => {
  const { api, query } = args;
  if (!api || !query) {
    return [];
  }

  try {
    return await jellyfinSearch(api, args);
  } catch (error) {
    if (!isAbortLikeError(error)) {
      writeErrorLog("Music search request failed", error);
    }
    return [];
  }
};
