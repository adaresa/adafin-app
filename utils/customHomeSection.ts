import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemDtoQueryResult,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi, getShowApi } from "@jellyfin/sdk/lib/utils/api";
import type {
  HomeSection,
  HomeSectionCustomEndpointResolver,
} from "@/utils/atoms/settings";
import { describeValueShape, isJellyfinId } from "@/utils/jellyfin/itemId";
import { writeToLog } from "@/utils/log";

// Keyed by server, account and place, so a refreshing home logs each empty section once.
const loggedSections = new Set<string>();

export const resetLoggedHomeSections = () => loggedSections.clear();

const isParentIdName = (name: string) => name.toLowerCase() === "parentid";

/**
 * Jellyfin binds the first parentId sent, in any case. Axios sends the
 * address's own parameters first, drops what follows a #, and skips null values.
 */
const firstSentParentId = ({
  endpoint,
  query,
}: HomeSectionCustomEndpointResolver): unknown => {
  const address = typeof endpoint === "string" ? endpoint.split("#")[0] : "";
  const queryStart = address.indexOf("?");
  if (queryStart !== -1) {
    const sent = new URLSearchParams(address.slice(queryStart + 1));
    for (const [name, value] of sent) {
      if (isParentIdName(name)) return value;
    }
  }
  if (query && typeof query === "object") {
    for (const [name, value] of Object.entries(query)) {
      if (isParentIdName(name) && value !== undefined && value !== null) {
        return value;
      }
    }
  }
  return undefined;
};

/** None or a blank one is no library at all; anything else has to read as an id. */
const isBindableParentId = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  isJellyfinId(value);

/**
 * The admin types the parentId into the plugin, and Jellyfin answers one it
 * cannot read with a 400, so the section is left empty without asking.
 */
const leaveEmpty = (
  api: Api,
  userId: string | undefined,
  index: number,
  parentId: unknown,
): BaseItemDto[] => {
  const shape = describeValueShape(parentId);
  const logKey = JSON.stringify([api.basePath, userId ?? null, index, shape]);
  if (!loggedSections.has(logKey)) {
    loggedSections.add(logKey);
    writeToLog(
      "WARN",
      `Left home section ${index + 1} empty: its parentId (${shape}) is not a Jellyfin id`,
    );
  }
  return [];
};

export const fetchCustomHomeSection = async (
  api: Api,
  {
    section,
    index,
    userId,
    pageParam,
    pageSize,
  }: {
    section: HomeSection;
    index: number;
    userId?: string;
    pageParam: number;
    pageSize: number;
  },
): Promise<BaseItemDto[]> => {
  if (section.items) {
    if (!isBindableParentId(section.items.parentId)) {
      return leaveEmpty(api, userId, index, section.items.parentId);
    }
    const response = await getLibraryApi(api).getItems({
      userId,
      startIndex: pageParam,
      limit: section.items?.limit || pageSize,
      recursive: true,
      includeItemTypes: section.items?.includeItemTypes,
      sortBy: section.items?.sortBy,
      sortOrder: section.items?.sortOrder,
      filters: section.items?.filters,
      parentId: section.items?.parentId,
    });
    return response.data.Items || [];
  }
  if (section.nextUp) {
    const response = await getShowApi(api).getNextUp({
      userId,
      startIndex: pageParam,
      limit: section.nextUp?.limit || pageSize,
      enableImageTypes: ["Primary", "Backdrop", "Thumb"],
      enableResumable: section.nextUp?.enableResumable,
      enableRewatching: section.nextUp?.enableRewatching,
    });
    return response.data.Items || [];
  }
  if (section.latest) {
    // getLatestMedia takes no startIndex, so it is paged client-side.
    const allData =
      (
        await getLibraryApi(api).getLatestMedia({
          userId,
          includeItemTypes: section.latest?.includeItemTypes,
          limit: section.latest?.limit || 10,
          isPlayed: section.latest?.isPlayed,
          groupItems: section.latest?.groupItems,
        })
      ).data || [];

    return allData.slice(pageParam, pageParam + pageSize);
  }
  if (section.custom) {
    const parentId = firstSentParentId(section.custom);
    if (!isBindableParentId(parentId)) {
      return leaveEmpty(api, userId, index, parentId);
    }
    const response = await api.pluginGet<BaseItemDtoQueryResult>(
      section.custom.endpoint,
      {
        params: {
          ...(section.custom.query || {}),
          userId,
          startIndex: pageParam,
          limit: pageSize,
        },
        headers: section.custom.headers || {},
      },
    );
    return response.data.Items || [];
  }
  return [];
};
