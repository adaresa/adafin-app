import { memo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { sizes } from "../space";
import { CardImage } from "./CardImage";
import { CardShell, OverlayStack, useCardPress } from "./cardParts";
import { KindMarker } from "./KindMarker";
import { TideText } from "./TideText";

export interface PosterCardProps {
  card: CardModel;
  /** 118 in a row; a grid passes its column width. */
  width?: number;
  /** Instead of opening the card's route. */
  onPress?: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
}

// A space, or Japanese, Chinese and Korean letters, which wrap anywhere.
const BREAKS = /[\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
/** A line may also end at a hyphen or a dash. */
const WRAPS_AFTER =
  /[-\u2010-\u2014/\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]$/;

/** Whether the first line ends inside a word, which only a word wider than the card does. */
const cutsWord = (title: string, firstLine: string): boolean => {
  const next = title[firstLine.length];
  return (
    next !== undefined &&
    title.startsWith(firstLine) &&
    !WRAPS_AFTER.test(firstLine) &&
    !BREAKS.test(next)
  );
};

/**
 * The poster card: 2:3 art with its overlays, the title (two lines with
 * larger text), then the subtitle or the kind marker.
 */
export const PosterCard = memo(function PosterCard({
  card,
  width = sizes.posterWidth,
  onPress,
  onLongPress,
}: PosterCardProps) {
  const { fontScale } = useWindowDimensions();
  const press = useCardPress(card, onPress);
  // The title, size and width at which two lines cut a word: one line then.
  const fit = `${card.title}|${fontScale}|${width}`;
  const [cutAt, setCutAt] = useState<string>();
  const twoLines = fontScale > 1 && BREAKS.test(card.title) && cutAt !== fit;
  const body = (
    <>
      <CardImage image={card.poster} placeholder={card.title}>
        <OverlayStack card={card} />
      </CardImage>
      <TideText
        variant='cardTitle'
        // One long word ends in "…": on two lines it would break in its middle.
        numberOfLines={twoLines ? 2 : 1}
        onTextLayout={
          twoLines
            ? ({ nativeEvent: { lines } }) => {
                if (lines.length > 1 && cutsWord(card.title, lines[0].text)) {
                  setCutAt(fit);
                }
              }
            : undefined
        }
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

  return (
    <CardShell
      card={card}
      width={width}
      press={press}
      onLongPress={onLongPress}
    >
      {body}
    </CardShell>
  );
});

const styles = StyleSheet.create({
  title: { marginTop: 8 },
  secondary: { marginTop: 2 },
});
