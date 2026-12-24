import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Image } from "expo-image";
import { tide } from "@/design/colors";
import { AwardsBadge } from "./AwardsBadge";
import css from "./Ratings.module.css";

const TOMATO = { width: 16, height: 16 };

/** What others thought of a title, in a browser: one quiet line of scores. */
export function Ratings({
  item,
  hideOfficialRating = false,
}: {
  item?: BaseItemDto | null;
  /** The page's meta line already names the age rating. */
  hideOfficialRating?: boolean;
}) {
  if (!item) return null;
  const age = hideOfficialRating ? undefined : item.OfficialRating;
  return (
    <div className={css.ratings}>
      {age ? <span className={css.age}>{age}</span> : null}
      {item.CommunityRating ? (
        <span className={css.score}>
          <Ionicons name='star' size={15} color={tide.waiting} />
          {item.CommunityRating.toFixed(1)}
        </span>
      ) : null}
      {item.CriticRating ? (
        <span className={css.score}>
          <Image
            source={
              item.CriticRating < 60
                ? require("@/assets/images/rt_rotten.svg")
                : require("@/assets/images/rt_fresh.svg")
            }
            style={TOMATO}
          />
          {item.CriticRating}%
        </span>
      ) : null}
      <AwardsBadge item={item} />
    </div>
  );
}
