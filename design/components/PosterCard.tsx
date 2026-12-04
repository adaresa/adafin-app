import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { sizes } from "../space";
import { CardImage } from "./CardImage";
import { OverlayStack, useCardPress } from "./cardParts";
import { KindMarker } from "./KindMarker";
import { PressableScale } from "./PressableScale";
import { TideText } from "./TideText";

export interface PosterCardProps {
  card: CardModel;
  /** 118 in a row (the mockups); a grid passes its column width. */
  width?: number;
  /** Instead of opening the card's route. */
  onPress?: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
}

/**
 * The poster card (design brief §4.2; mockup `poster()`): 2:3 art with the
 * "N new" capsule, the downloaded check and a progress bar; the title in one
 * line under it (two with larger text) and one secondary line: the
 * subtitle, or the kind marker.
 */
export const PosterCard = memo(function PosterCard({
  card,
  width = sizes.posterWidth,
  onPress,
  onLongPress,
}: PosterCardProps) {
  const { fontScale } = useWindowDimensions();
  const press = useCardPress(card, onPress);
  const body = (
    <>
      <CardImage image={card.poster} placeholder={card.title}>
        <OverlayStack card={card} />
      </CardImage>
      <TideText
        variant='cardTitle'
        numberOfLines={fontScale > 1 ? 2 : 1}
        style={styles.title}
      >
        {card.title}
      </TideText>
      <View style={styles.secondary}>
        {card.subtitle ? (
          <TideText variant='caption' color='text2' numberOfLines={1} tabular>
            {card.subtitle}
          </TideText>
        ) : (
          <KindMarker kind={card.mediaKind} label={card.mediaLabel} />
        )}
      </View>
    </>
  );

  if (!press) {
    return (
      <View
        style={{ width }}
        accessible
        accessibilityLabel={card.accessibilityLabel}
      >
        {body}
      </View>
    );
  }
  return (
    <PressableScale
      style={{ width }}
      onPress={press}
      onLongPress={onLongPress ? () => onLongPress(card) : undefined}
      accessibilityRole='button'
      accessibilityLabel={card.accessibilityLabel}
    >
      {body}
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  title: { marginTop: 8 },
  secondary: { marginTop: 2 },
});
