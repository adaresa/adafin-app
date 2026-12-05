import axios from "axios";
import { STREAMYSTATS_REQUEST_TIMEOUT_MS } from "@/constants/Streamystats";
import { getIntegrationHeaders } from "@/utils/customHeaders";
import { toRecommendationIds, toSearchIds } from "./responses";
import type {
  AddWatchlistItemResponse,
  CreateWatchlistRequest,
  CreateWatchlistResponse,
  DeleteWatchlistResponse,
  GetWatchlistItemsParams,
  GetWatchlistsResponse,
  RemoveWatchlistItemResponse,
  StreamystatsRecommendationsFullResponse,
  StreamystatsRecommendationsIdsResponse,
  StreamystatsRecommendationsParams,
  StreamystatsSearchFullResponse,
  StreamystatsSearchIdsResponse,
  StreamystatsSearchParams,
  StreamystatsWatchlistDetailFullResponse,
  StreamystatsWatchlistDetailIdsResponse,
  StreamystatsWatchlistDetailParams,
  StreamystatsWatchlistsFullResponse,
  StreamystatsWatchlistsParams,
  UpdateWatchlistRequest,
  UpdateWatchlistResponse,
} from "./types";

/** Skips empty values, but sends a boolean either way; keeps the order given. */
const toQuery = (
  entries: Record<string, string | number | boolean | undefined>,
): string => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value === "boolean" || value) query.set(key, String(value));
  }
  return query.toString();
};

interface StreamystatsApiConfig {
  serverUrl: string;
  jellyfinToken: string;
}

export const createStreamystatsApi = (config: StreamystatsApiConfig) => {
  const { serverUrl, jellyfinToken } = config;

  const baseUrl = serverUrl.endsWith("/") ? serverUrl.slice(0, -1) : serverUrl;

  const headers = {
    // Proxy auth headers first: the Jellyfin token below must win a collision.
    ...getIntegrationHeaders("streamystats"),
    Authorization: `MediaBrowser Token="${jellyfinToken}"`,
  };

  const search = async (
    params: StreamystatsSearchParams,
    signal?: AbortSignal,
  ): Promise<
    StreamystatsSearchIdsResponse | StreamystatsSearchFullResponse
  > => {
    const queryParams = new URLSearchParams();
    queryParams.set("q", params.q);

    if (params.limit) {
      queryParams.set("limit", params.limit.toString());
    }
    if (params.format) {
      queryParams.set("format", params.format);
    }
    if (params.type) {
      queryParams.set("type", params.type);
    }

    const url = `${baseUrl}/api/search?${queryParams.toString()}`;
    const response = await axios.get(url, { headers, signal });

    return response.data;
  };

  const searchIds = async (
    query: string,
    type?: StreamystatsSearchParams["type"],
    limit?: number,
    signal?: AbortSignal,
  ): Promise<StreamystatsSearchIdsResponse> => {
    return toSearchIds(
      await search(
        {
          q: query,
          format: "ids",
          type,
          limit,
        },
        signal,
      ),
    );
  };

  const searchFull = async (
    query: string,
    type?: StreamystatsSearchParams["type"],
    limit?: number,
  ): Promise<StreamystatsSearchFullResponse> => {
    return search({
      q: query,
      format: "full",
      type,
      limit,
    }) as Promise<StreamystatsSearchFullResponse>;
  };

  const getRecommendations = async (
    params: StreamystatsRecommendationsParams,
  ): Promise<
    | StreamystatsRecommendationsIdsResponse
    | StreamystatsRecommendationsFullResponse
  > => {
    const query = toQuery({
      serverId: params.serverId,
      serverName: params.serverName,
      jellyfinServerId: params.jellyfinServerId,
      limit: params.limit,
      type: params.type,
      range: params.range,
      format: params.format,
      includeBasedOn: params.includeBasedOn,
      includeReasons: params.includeReasons,
    });
    const url = `${baseUrl}/api/recommendations?${query}`;
    const response = await axios.get(url, { headers });

    return response.data;
  };

  const getRecommendationIds = async (
    jellyfinServerId: string,
    type?: StreamystatsRecommendationsParams["type"],
    limit?: number,
  ): Promise<StreamystatsRecommendationsIdsResponse> => {
    return toRecommendationIds(
      await getRecommendations({
        jellyfinServerId,
        format: "ids",
        type,
        limit,
        includeBasedOn: false,
        includeReasons: false,
      }),
    );
  };

  const getPromotedWatchlists = async (
    params: StreamystatsWatchlistsParams,
  ): Promise<StreamystatsWatchlistsFullResponse> => {
    const query = toQuery({
      serverId: params.serverId,
      serverName: params.serverName,
      serverUrl: params.serverUrl,
      jellyfinServerId: params.jellyfinServerId,
      limit: params.limit,
      format: params.format,
      includePreview: params.includePreview,
    });
    const url = `${baseUrl}/api/watchlists/promoted?${query}`;
    const response = await axios.get(url, { headers });

    return response.data;
  };

  const getWatchlistItemIds = async (
    params: StreamystatsWatchlistDetailParams,
  ): Promise<StreamystatsWatchlistDetailIdsResponse> => {
    const query = toQuery({
      format: "ids",
      serverId: params.serverId,
      serverName: params.serverName,
      serverUrl: params.serverUrl,
      jellyfinServerId: params.jellyfinServerId,
    });
    const url = `${baseUrl}/api/watchlists/${params.watchlistId}?${query}`;
    const response = await axios.get(url, { headers });

    return response.data;
  };

  /** Own and public. */
  const getWatchlists = async (
    signal?: AbortSignal,
  ): Promise<GetWatchlistsResponse> => {
    const url = `${baseUrl}/api/watchlists`;
    const response = await axios.get(url, {
      headers,
      signal,
      timeout: STREAMYSTATS_REQUEST_TIMEOUT_MS,
    });
    return response.data;
  };

  const createWatchlist = async (
    data: CreateWatchlistRequest,
  ): Promise<CreateWatchlistResponse> => {
    const url = `${baseUrl}/api/watchlists`;
    const response = await axios.post(url, data, { headers });
    return response.data;
  };

  const getWatchlistDetail = async (
    watchlistId: number,
    params?: GetWatchlistItemsParams,
  ): Promise<StreamystatsWatchlistDetailFullResponse> => {
    const query = toQuery({
      format: "full",
      type: params?.type,
      sort: params?.sort,
    });
    const url = `${baseUrl}/api/watchlists/${watchlistId}?${query}`;
    const response = await axios.get(url, { headers });
    return response.data;
  };

  /** Owner only, as are the writes below. */
  const updateWatchlist = async (
    watchlistId: number,
    data: UpdateWatchlistRequest,
  ): Promise<UpdateWatchlistResponse> => {
    const url = `${baseUrl}/api/watchlists/${watchlistId}`;
    const response = await axios.patch(url, data, { headers });
    return response.data;
  };

  const deleteWatchlist = async (
    watchlistId: number,
  ): Promise<DeleteWatchlistResponse> => {
    const url = `${baseUrl}/api/watchlists/${watchlistId}`;
    const response = await axios.delete(url, { headers });
    return response.data;
  };

  const addWatchlistItem = async (
    watchlistId: number,
    itemId: string,
  ): Promise<AddWatchlistItemResponse> => {
    const url = `${baseUrl}/api/watchlists/${watchlistId}/items`;
    const response = await axios.post(url, { itemId }, { headers });
    return response.data;
  };

  const removeWatchlistItem = async (
    watchlistId: number,
    itemId: string,
  ): Promise<RemoveWatchlistItemResponse> => {
    const url = `${baseUrl}/api/watchlists/${watchlistId}/items/${itemId}`;
    const response = await axios.delete(url, { headers });
    return response.data;
  };

  return {
    search,
    searchIds,
    searchFull,
    getRecommendations,
    getRecommendationIds,
    getPromotedWatchlists,
    getWatchlistItemIds,
    getWatchlists,
    createWatchlist,
    getWatchlistDetail,
    updateWatchlist,
    deleteWatchlist,
    addWatchlistItem,
    removeWatchlistItem,
  };
};
