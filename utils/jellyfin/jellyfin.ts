import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

export const getAuthHeaders = (api: Api): Record<string, string> => ({
  Authorization: `MediaBrowser DeviceId="${api.deviceInfo.id}", Token="${api.accessToken}"`,
});

// `in` throws on a non-object, and a proxy's page in place of an item is a string.
export function isBaseItemDto(item: any): item is BaseItemDto {
  return (
    typeof item === "object" &&
    item !== null &&
    "BackdropImageTags" in item &&
    "ImageTags" in item
  );
}

/** An object with its Id, not a captive portal's or proxy's 200 page. */
export const isJellyfinItem = (value: unknown): value is BaseItemDto =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as { Id?: unknown }).Id === "string";

/** refetchOnMount that refetches a cached non-item even while fresh. */
export const refetchUnlessItem = (query: {
  state: { data: unknown };
}): boolean | "always" => (isJellyfinItem(query.state.data) ? true : "always");
