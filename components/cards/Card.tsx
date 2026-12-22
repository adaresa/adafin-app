import { LinearGradient } from "expo-linear-gradient";
import isEqual from "lodash/isEqual";
import { memo, useCallback } from "react";
import {
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { PressableScale } from "@/design/components/PressableScale";
import { ProgressBar } from "@/design/components/ProgressBar";
import { TideText } from "@/design/components/TideText";
import { CardArtwork } from "./CardArtwork";
import {
  CARD_LAYOUTS,
  type CardData,
  type CardKind,
  type CardSlots,
  POSTER_SUBTITLE_GAP,
  POSTER_TITLE_GAP,
  posterTitleLines,
} from "./CardData";

type CardProps = {
  card: CardData;
  kind: CardKind;
  /** Overrides the kind's card width — a grid sizes cards by its columns. */
  width?: number;
  /**
   * "over": text on the artwork behind a frosted band. "below": text
   * underneath, for longer rows. A portrait card has neither by default: it is
   * the poster Home and Watch draw.
   */
  textPlacement?: "over" | "below";
  slots?: Pick<CardSlots, "overlay" | "footer">;
  onPress: (id: string) => void;
  onLongPress?: (id: string) => void;
};

const CardComponent: React.FC<CardProps> = ({
  card,
  kind,
  width,
  textPlacement,
  slots,
  onPress,
  onLongPress,
}) => {
  const layout = CARD_LAYOUTS[kind];
  const cardWidth = width ?? layout.cardWidth;
  const height = cardWidth / (card.aspectRatio ?? layout.aspectRatio);
  const progress = Math.min(Math.max(card.progress ?? 0, 0), 1);
  const isPoster = kind === "portrait" && !textPlacement;
  const isOver = !isPoster && textPlacement !== "below";
  const { fontScale } = useWindowDimensions();

  const handlePress = useCallback(() => {
    onPress(card.id);
  }, [onPress, card.id]);

  const handleLongPress = useCallback(() => {
    onLongPress?.(card.id);
  }, [onLongPress, card.id]);

  const progressBar = progress > 0 && (
    <View
      style={{
        height: 3,
        borderRadius: 2,
        marginTop: 5,
        backgroundColor: "rgba(255,255,255,0.25)",
      }}
    >
      <View
        style={{
          height: 3,
          borderRadius: 2,
          width: `${progress * 100}%`,
          backgroundColor: Colors.primary,
        }}
      />
    </View>
  );

  if (isPoster) {
    return (
      <PressableScale
        onPress={handlePress}
        onLongPress={onLongPress ? handleLongPress : undefined}
        accessibilityRole='button'
        style={{ width: cardWidth, opacity: card.dimmed ? 0.5 : 1 }}
      >
        <CardArtwork
          // Home's posters carry no unwatched dot or count.
          card={{ ...card, unwatched: false, unplayedCount: 0 }}
          width={cardWidth}
          height={height}
          cornerRadius={layout.cornerRadius}
          overlay={
            <>
              {slots?.overlay?.(card)}
              {progress > 0 ? (
                <ProgressBar
                  fraction={progress}
                  onImage
                  style={styles.posterProgress}
                />
              ) : null}
            </>
          }
        />
        <TideText
          variant='cardTitle'
          numberOfLines={posterTitleLines(fontScale)}
          style={styles.posterTitle}
        >
          {card.title}
        </TideText>
        {card.subtitle ? (
          <TideText
            variant='caption'
            color='text2'
            numberOfLines={1}
            tabular
            style={styles.posterSubtitle}
          >
            {card.subtitle}
          </TideText>
        ) : null}
        {slots?.footer?.(card)}
      </PressableScale>
    );
  }

  return (
    <TouchableOpacity
      onPress={handlePress}
      onLongPress={onLongPress ? handleLongPress : undefined}
      style={{ width: cardWidth, opacity: card.dimmed ? 0.5 : 1 }}
    >
      <View>
        <CardArtwork
          card={card}
          width={cardWidth}
          height={height}
          cornerRadius={layout.cornerRadius}
          overlay={slots?.overlay?.(card)}
        />

        {isOver && (
          <>
            <LinearGradient
              colors={["transparent", "rgba(0,0,0,0.85)"]}
              pointerEvents='none'
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: height * layout.frostFraction,
                borderBottomLeftRadius: layout.cornerRadius,
                borderBottomRightRadius: layout.cornerRadius,
              }}
            />
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                paddingHorizontal: 10,
                paddingBottom: 9,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ fontSize: 13, fontWeight: "600" }}
              >
                {card.title}
              </Text>
              {Boolean(card.subtitle) && (
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }}
                >
                  {card.subtitle}
                </Text>
              )}
              {progressBar}
            </View>
          </>
        )}
      </View>

      {!isOver && (
        <View style={{ paddingTop: 6 }}>
          {progressBar}
          <Text
            numberOfLines={2}
            style={{ fontSize: 13, fontWeight: "600", marginTop: 2 }}
          >
            {card.title}
          </Text>
          {Boolean(card.subtitle) && (
            <Text
              numberOfLines={1}
              style={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }}
            >
              {card.subtitle}
            </Text>
          )}
          {Boolean(card.detail) && (
            <Text
              numberOfLines={1}
              style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}
            >
              {card.detail}
            </Text>
          )}
        </View>
      )}

      {slots?.footer?.(card)}
    </TouchableOpacity>
  );
};

export const Card = memo(CardComponent, isEqual);

const styles = StyleSheet.create({
  posterProgress: { position: "absolute", left: 8, right: 8, bottom: 8 },
  posterTitle: { marginTop: POSTER_TITLE_GAP },
  posterSubtitle: { marginTop: POSTER_SUBTITLE_GAP },
});
