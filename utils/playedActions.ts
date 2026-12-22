import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * Which played marks would change anything: both for something begun or partly
 * watched, and where the server didn't say.
 */
export const playedActions = ({
  UserData: data,
  RecursiveItemCount: total,
}: Pick<BaseItemDto, "UserData" | "RecursiveItemCount">): {
  markPlayed: boolean;
  markUnplayed: boolean;
} => {
  if (!data) return { markPlayed: true, markUnplayed: true };
  if (data.Played) return { markPlayed: false, markUnplayed: true };

  const left = data.UnplayedItemCount;
  // A container: its watched children show only in the counts.
  const partly = left != null && (total == null || left < total);
  const begun =
    Boolean(data.PlaybackPositionTicks) || Boolean(data.PlayedPercentage);
  return { markPlayed: true, markUnplayed: partly || begun };
};
