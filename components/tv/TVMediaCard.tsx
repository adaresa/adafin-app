import { memo, useCallback } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { ProgressBar } from "@/design/components/ProgressBar";
import { TideIcon } from "@/design/components/TideIcon";
import { aspect, radii } from "@/design/space";
import type { CardModel } from "@/utils/media/cardModel";
import { scaleSize } from "@/utils/scaleSize";
import { TVArtworkButton } from "./TVArtworkButton";
import { TVText } from "./TVText";

export interface TVMediaCardProps {
  card: CardModel;
  shape: "poster" | "wide";
  width: number;
  onPress: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
  onFocus?: (card: CardModel) => void;
  onBlur?: (card: CardModel) => void;
  hasTVPreferredFocus?: boolean;
  /** OK plays instead of opening a page: the focused card says so. */
  plays?: boolean;
  /** Off where the page tells the focused card's name elsewhere. */
  showText?: boolean;
  refSetter?: (view: ViewInstance | null) => void;
}

/** The TV's card for a CardModel, the shape the phones' cards render from. */
export const TVMediaCard = memo(function TVMediaCard({
  card,
  shape,
  width,
  onPress,
  onLongPress,
  onFocus,
  onBlur,
  hasTVPreferredFocus,
  plays = false,
  showText = true,
  refSetter,
}: TVMediaCardProps) {
  const press = useCallback(() => onPress(card), [onPress, card]);
  const longPress = useCallback(() => onLongPress?.(card), [onLongPress, card]);
  const focus = useCallback(() => onFocus?.(card), [onFocus, card]);
  const blur = useCallback(() => onBlur?.(card), [onBlur, card]);
  const fraction = card.progress?.fraction ?? 0;
  const { newCount, newLabel, finished } = card.badges;

  return (
    <View style={{ width }}>
      <TVArtworkButton
        width={width}
        aspectRatio={shape === "wide" ? aspect.landscape : aspect.poster}
        refSetter={refSetter}
        onPress={press}
        onLongPress={onLongPress ? longPress : undefined}
        onFocus={focus}
        onBlur={blur}
        hasTVPreferredFocus={hasTVPreferredFocus}
        accessibilityLabel={card.accessibilityLabel}
        focusedOverlay={plays ? <PlayGlyph /> : undefined}
      >
        <CardImage
          image={shape === "wide" ? card.wide : card.poster}
          placeholder={card.title}
        />
        {newCount > 0 && newLabel ? (
          <View style={styles.badge}>
            <TVText
              variant='caption'
              color='onAccent'
              numberOfLines={1}
              style={styles.badgeText}
            >
              {newLabel}
            </TVText>
          </View>
        ) : finished ? (
          <View style={styles.watched}>
            <TideIcon name='check' size={scaleSize(22)} color={tide.bg} />
          </View>
        ) : null}
        {fraction > 0 && fraction < 1 ? (
          <ProgressBar fraction={fraction} onImage style={styles.progress} />
        ) : null}
      </TVArtworkButton>
      {showText ? (
        <View style={styles.text}>
          <TVText variant='caption' numberOfLines={1} style={styles.title}>
            {card.title}
          </TVText>
          <TVText variant='caption' color='text2' numberOfLines={1}>
            {card.subtitle ?? card.mediaLabel}
          </TVText>
        </View>
      ) : null}
    </View>
  );
});

function PlayGlyph() {
  return (
    <View style={styles.glyphArea} pointerEvents='none'>
      <View style={styles.glyph}>
        <TideIcon name='play' size={scaleSize(40)} color={tide.text} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    top: scaleSize(12),
    right: scaleSize(12),
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(3),
    borderRadius: radii.capsule,
    backgroundColor: tide.accent,
  },
  badgeText: { fontWeight: "600" },
  watched: {
    position: "absolute",
    top: scaleSize(12),
    right: scaleSize(12),
    width: scaleSize(34),
    height: scaleSize(34),
    borderRadius: radii.capsule,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.text,
  },
  progress: {
    position: "absolute",
    left: scaleSize(16),
    right: scaleSize(16),
    bottom: scaleSize(16),
    height: scaleSize(6),
  },
  text: { marginTop: scaleSize(16), gap: scaleSize(2) },
  title: { fontWeight: "600" },
  glyphArea: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    width: scaleSize(72),
    height: scaleSize(72),
    borderRadius: radii.capsule,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(tide.bg, 0.62),
  },
});
