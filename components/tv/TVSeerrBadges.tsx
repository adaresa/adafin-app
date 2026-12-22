import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import type React from "react";
import { View } from "react-native";
import {
  SeerrMediaBadgeColors,
  SeerrStatusBadgeColors,
} from "@/constants/Colors";
import { SEERR_TV_BADGE_INSET, SEERR_TV_BADGE_SIZE } from "@/constants/Seerr";
import { tide } from "@/design/colors";
import { seerrStatusBadge } from "@/features/seerr/statusBadge";
import { type MediaStatus, MediaType } from "@/features/seerr/types";
import { scaleSize } from "@/utils/scaleSize";

/** As the phone draws them: the type top left, where the title is top right. */
export const TVSeerrBadges: React.FC<{
  mediaType?: "movie" | "tv";
  status?: MediaStatus;
  canRequest: boolean;
}> = ({ mediaType, status, canRequest }) => {
  const size = scaleSize(SEERR_TV_BADGE_SIZE);
  const inset = scaleSize(SEERR_TV_BADGE_INSET);
  const badge = seerrStatusBadge(status, canRequest);
  const circle = {
    position: "absolute",
    top: inset,
    width: size,
    height: size,
    borderRadius: size / 2,
    alignItems: "center",
    justifyContent: "center",
  } as const;

  return (
    <>
      {mediaType && (
        <View
          pointerEvents='none'
          style={[
            circle,
            {
              left: inset,
              backgroundColor: SeerrMediaBadgeColors.background,
              borderWidth: 1,
              borderColor: SeerrMediaBadgeColors.border,
            },
          ]}
        >
          {mediaType === MediaType.MOVIE ? (
            <MaterialCommunityIcons
              name='movie-open'
              size={size * 0.55}
              color='white'
            />
          ) : (
            <Feather name='tv' size={size * 0.55} color='white' />
          )}
        </View>
      )}
      {badge && (
        <View
          pointerEvents='none'
          style={[
            circle,
            {
              right: inset,
              backgroundColor: SeerrStatusBadgeColors[badge.tone],
            },
          ]}
        >
          <MaterialCommunityIcons
            name={badge.icon}
            size={size * 0.62}
            color={badge.tone === "request" ? tide.onAccent : "white"}
          />
        </View>
      )}
    </>
  );
};
