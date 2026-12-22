import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

const lastMark = new Map<string, boolean>();

/** Notes a mark the server took: Search, grids and watchlists don't refetch after one. */
export const rememberPlayedMark = (itemId: string, played: boolean) => {
  lastMark.set(itemId, played);
};

/**
 * Which played marks would change anything: both for something begun or partly
 * watched, where the server didn't say, and where the item in hand is older
 * than its last mark.
 */
export const playedActions = ({
  Id: id,
  UserData: data,
  RecursiveItemCount: total,
}: Pick<BaseItemDto, "Id" | "UserData" | "RecursiveItemCount">): {
  markPlayed: boolean;
  markUnplayed: boolean;
} => {
  if (!data) return { markPlayed: true, markUnplayed: true };
  const marked = id ? lastMark.get(id) : undefined;
  if (marked !== undefined && marked !== Boolean(data.Played)) {
    return { markPlayed: true, markUnplayed: true };
  }
  if (data.Played) return { markPlayed: false, markUnplayed: true };

  const left = data.UnplayedItemCount;
  // A container: its watched children show only in the counts.
  const partly = left != null && (total == null || left < total);
  const begun =
    Boolean(data.PlaybackPositionTicks) || Boolean(data.PlayedPercentage);
  return { markPlayed: true, markUnplayed: partly || begun };
};
