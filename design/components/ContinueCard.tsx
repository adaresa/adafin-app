import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { sizes } from "../space";
import { CardImage } from "./CardImage";
import { BadgeOverlay, DownloadedOverlay, useCardPress } from "./cardParts";
import { KindMarker } from "./KindMarker";
import { PressableScale } from "./PressableScale";
import { ProgressBar } from "./ProgressBar";
import { TideText } from "./TideText";

/** Under this much progress the bar still shows a sliver, so a started item looks started. */
const MIN_VISIBLE_FRACTION = 0.003;

export interface ContinueCardProps {
  card: CardModel;
  /** 272 on Home's Continue, 220 on Watch's Up next. */
  width?: number;
  onPress?: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
}

/**
 * The landscape continue card (design brief §4.2; mockup Home "Continue"):
 * a 16:9 still for an episode or a film, the cover inset on its blur for a
 * chapter; the title with what's left on the right; the kind glyph and
 * where you are; then the bar under the text.
 */
export const ContinueCard = memo(function ContinueCard({
  card,
  width = sizes.continueWidth,
  onPress,
  onLongPress,
}: ContinueCardProps) {
  const { fontScale } = useWindowDimensions();
  const press = useCardPress(card, onPress);
  const where = card.subtitle ?? card.progress?.where ?? card.mediaLabel;
  const left = card.progress?.left;
  // With larger text the "left" label moves under the title instead of
  // squeezing it.
  const stacked = fontScale > 1.3;

  const body = (
    <>
      <CardImage image={card.wide} placeholder={card.title}>
        <DownloadedOverlay card={card} />
        <BadgeOverlay card={card} />
      </CardImage>
      <View style={[styles.lines, stacked && styles.stacked]}>
        <View style={styles.main}>
          <TideText variant='rowTitle' numberOfLines={fontScale > 1 ? 2 : 1}>
            {card.title}
          </TideText>
          <View style={styles.where}>
            <KindMarker
              kind={card.mediaKind}
              label={where}
              variant='secondary'
            />
          </View>
        </View>
        {left ? (
          <TideText
            variant='caption'
            color='text2'
            numberOfLines={1}
            tabular
            style={stacked ? undefined : styles.left}
          >
            {left}
          </TideText>
        ) : null}
      </View>
      <ProgressBar
        fraction={Math.max(card.progress?.fraction ?? 0, MIN_VISIBLE_FRACTION)}
        style={styles.bar}
      />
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
  lines: {
    marginTop: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  stacked: { flexDirection: "column", gap: 2 },
  main: { flexShrink: 1, minWidth: 0 },
  where: { marginTop: 2 },
  left: { paddingTop: 2 },
  bar: { marginTop: 8 },
});
