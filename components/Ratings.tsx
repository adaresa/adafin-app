import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Image } from "expo-image";
import { View, type ViewProps } from "react-native";
import {
  DETAIL_FACTS_MAX_FONT_SCALE,
  useTextScale,
} from "@/design/useTextScale";
import { AwardsBadge } from "./AwardsBadge";
import { Badge } from "./Badge";

interface Props extends ViewProps {
  item?: BaseItemDto | null;
  /** The page's meta line already names the age rating. */
  hideOfficialRating?: boolean;
}

export const Ratings: React.FC<Props> = ({
  item,
  hideOfficialRating = false,
  className,
  ...props
}) => {
  const iconSize = 14 * useTextScale(DETAIL_FACTS_MAX_FONT_SCALE);
  if (!item) return null;
  return (
    // Appended, not spread last: spreading props replaces this className and drops the row's layout.
    <View
      {...props}
      className={`flex flex-row flex-wrap items-center mt-2 gap-2 ${className ?? ""}`}
    >
      {item.OfficialRating && !hideOfficialRating && (
        <Badge
          text={item.OfficialRating}
          variant='gray'
          maxFontScale={DETAIL_FACTS_MAX_FONT_SCALE}
        />
      )}
      {item.CommunityRating && (
        <Badge
          text={item.CommunityRating.toFixed(1)}
          variant='gray'
          maxFontScale={DETAIL_FACTS_MAX_FONT_SCALE}
          iconLeft={<Ionicons name='star' size={iconSize} color='gold' />}
        />
      )}
      {item.CriticRating && (
        <Badge
          text={item.CriticRating}
          variant='gray'
          maxFontScale={DETAIL_FACTS_MAX_FONT_SCALE}
          iconLeft={
            <Image
              source={
                item.CriticRating < 60
                  ? require("@/assets/images/rt_rotten.svg")
                  : require("@/assets/images/rt_fresh.svg")
              }
              style={{
                width: iconSize,
                height: iconSize,
              }}
            />
          }
        />
      )}
      <AwardsBadge item={item} />
    </View>
  );
};
