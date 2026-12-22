import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { POSTER_IMAGE_TRANSITION } from "@/constants/Values";
import { tide } from "@/design/colors";
import type { CardData } from "./CardData";

const ARTWORK_PLACEHOLDER_COLOR = "#1a1a1a";

type Props = {
  card: CardData;
  width: number;
  height: number;
  cornerRadius: number;
  /** Progress bar along the artwork's bottom edge; a poster card draws its own in the frost. */
  edgeProgress?: boolean;
  overlay?: React.ReactNode;
};

export const CardArtwork: React.FC<Props> = ({
  card,
  width,
  height,
  cornerRadius,
  edgeProgress = false,
  overlay,
}) => {
  const { t } = useTranslation();
  const progress = Math.min(Math.max(card.progress ?? 0, 0), 1);
  const unplayed = card.unplayedCount ?? 0;
  // A live program has no unplayed count to show, so LIVE takes the corner.
  const badgeLabel = card.live
    ? t("player.live")
    : (card.badgeLabel ??
      (unplayed > 0 ? (unplayed >= 1000 ? "1k+" : `${unplayed}`) : null));

  return (
    <View
      style={{
        width,
        height,
        borderRadius: cornerRadius,
        overflow: "hidden",
        borderWidth: 0.5,
        borderColor: "rgba(255,255,255,0.12)",
        // A reused cell drops the previous artwork; the new one fades in over this.
        backgroundColor: ARTWORK_PLACEHOLDER_COLOR,
      }}
    >
      {card.imageUrl ? (
        <Image
          id={card.id}
          recyclingKey={card.id}
          transition={POSTER_IMAGE_TRANSITION}
          source={{ uri: card.imageUrl }}
          cachePolicy='memory-disk'
          contentFit='cover'
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <View style={{ flex: 1, backgroundColor: ARTWORK_PLACEHOLDER_COLOR }} />
      )}

      {overlay}

      {edgeProgress && progress > 0 && (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            backgroundColor: "rgba(255,255,255,0.25)",
          }}
        >
          <View
            style={{
              height: 3,
              width: `${progress * 100}%`,
              backgroundColor: Colors.primary,
            }}
          />
        </View>
      )}

      {badgeLabel ? (
        <View
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: card.live ? Colors.live : Colors.primary,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "700",
              color: card.live ? Colors.text : tide.onAccent,
            }}
          >
            {badgeLabel}
          </Text>
        </View>
      ) : (
        card.unwatched && (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              width: 13,
              height: 13,
              borderRadius: 6.5,
              backgroundColor: Colors.primary,
            }}
          />
        )
      )}
    </View>
  );
};
