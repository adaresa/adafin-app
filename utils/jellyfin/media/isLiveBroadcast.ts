import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/** Broadcast live, not a rerun; not "on air now". Jellyfin 12 reads it from XMLTV too. */
export const isLiveBroadcast = (item: BaseItemDto): boolean =>
  item.Type === "Program" && item.IsLive === true;
