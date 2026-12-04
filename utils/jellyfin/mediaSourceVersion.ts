import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";

/**
 * Grouped versions always list the primary, whose source ID is the item ID;
 * plugin, channel and Live TV source IDs name no item.
 */
export const isAlternateVersion = (
  itemId: string | null | undefined,
  mediaSources: MediaSourceInfo[] | null | undefined,
  mediaSourceId: string | null | undefined,
): boolean =>
  !!itemId &&
  !!mediaSourceId &&
  mediaSourceId !== itemId &&
  (mediaSources?.length ?? 0) > 1 &&
  !!mediaSources?.some((s) => s.Id === itemId);

/** The item's RunTimeTicks is its primary version's; a cut can differ. */
export const getPlayingRunTimeTicks = (
  item: Pick<BaseItemDto, "RunTimeTicks">,
  mediaSource: Pick<MediaSourceInfo, "RunTimeTicks"> | null | undefined,
): number => mediaSource?.RunTimeTicks || item.RunTimeTicks || 0;
