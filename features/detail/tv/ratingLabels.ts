import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/** The viewers' score, for the line under the title: "★ 8.4". */
export const ratingLabels = ({
  CommunityRating,
}: Pick<BaseItemDto, "CommunityRating">): string[] =>
  CommunityRating ? [`★ ${CommunityRating.toFixed(1)}`] : [];
