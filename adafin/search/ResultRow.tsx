import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { CardImage } from "@/adafin/design/components/CardImage";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { aspect, layout, radii, sizes } from "@/adafin/design/space";
import type { CardImage as CardImageModel } from "@/adafin/media/cardModel";

/** The poster's width in a result row (mockup A: 46). */
export const RESULT_ROW_IMAGE_WIDTH = 46;
/** From this font scale up the title gets a second line. */
const TWO_LINE_SCALE = 1.2;

export interface ResultRowProps {
  title: string;
  /** The second line: kind, year, progress or a status. */
  detail?: string;
  /** The kind glyph before the second line. */
  icon?: TideIconName;
  image: CardImageModel;
  /** A round image (a person, an artist). */
  round?: boolean;
  /** What sits at the end: a chevron by default, a button or a status. */
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

/**
 * One result (mockup A, "Search & Add"): a small poster, the title, one
 * secondary line with the kind glyph, and a chevron, a Request button or a
 * status at the end. The whole row is one button for VoiceOver; a trailing
 * button stays its own.
 */
export function ResultRow({
  title,
  detail,
  icon,
  image,
  round,
  trailing,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
}: ResultRowProps) {
  const { fontScale } = useWindowDimensions();
  const height = RESULT_ROW_IMAGE_WIDTH / aspect.poster;
  const box = round
    ? { width: RESULT_ROW_IMAGE_WIDTH, height: RESULT_ROW_IMAGE_WIDTH }
    : { width: RESULT_ROW_IMAGE_WIDTH, height };
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={!onPress}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
        accessibilityRole='button'
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
      >
        <View style={box}>
          <CardImage
            image={{ ...image, aspect: round ? 1 : aspect.poster }}
            placeholder={title}
            radius={round ? RESULT_ROW_IMAGE_WIDTH / 2 : radii.imageSmall}
          />
        </View>
        <View style={styles.text}>
          <TideText
            variant='rowTitle'
            numberOfLines={fontScale >= TWO_LINE_SCALE ? 2 : 1}
          >
            {title}
          </TideText>
          {detail ? (
            <View style={styles.detail}>
              {icon ? (
                <TideIcon
                  name={icon}
                  size={sizes.inlineIcon}
                  color={tide.text2}
                />
              ) : null}
              <TideText
                variant='secondary'
                color='text2'
                numberOfLines={fontScale >= TWO_LINE_SCALE ? 2 : 1}
                tabular
                style={styles.detailText}
              >
                {detail}
              </TideText>
            </View>
          ) : null}
        </View>
        {trailing === undefined && onPress ? (
          <TideIcon name='chevronRight' size={16} color={tide.text3} />
        ) : null}
      </Pressable>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

/** The hairline between two rows, from the text's edge (mockup A). */
export function ResultSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: layout.screenMargin,
  },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingVertical: 8,
    minHeight: sizes.minTarget,
  },
  pressed: { opacity: 0.6 },
  text: { flex: 1, minWidth: 0 },
  detail: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  detailText: { flexShrink: 1 },
  trailing: { marginLeft: 10 },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: tide.line,
    marginLeft: layout.screenMargin + RESULT_ROW_IMAGE_WIDTH + 12,
  },
});
