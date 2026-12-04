import type { Api } from "@jellyfin/sdk";
import type { BaseItemKind } from "@jellyfin/sdk/lib/generated-client/models";
import { getFilterApi } from "@jellyfin/sdk/lib/utils/api";

// Without `includeItemTypes` the server also reports ratings only episodes carry, and on
// Jellyfin 10.11 picking one of those empties a Shows library.
export const fetchOfficialRatings = async (
  api: Api,
  request: {
    userId?: string;
    parentId: string;
    includeItemTypes: BaseItemKind[] | undefined;
  },
): Promise<string[]> => {
  const response = await getFilterApi(api).getQueryFiltersLegacy(request);
  return response.data?.OfficialRatings ?? [];
};

// A saved rating the library no longer reports stays, so it can be taken back.
export const withSelectedRatings = (
  options: string[],
  selected: string[],
): string[] => {
  const missing = selected.filter((rating) => !options.includes(rating));
  return missing.length === 0 ? options : [...options, ...missing];
};
