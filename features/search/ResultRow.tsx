import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { usePressFeedback } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { aspect, layout, radii, sizes } from "@/design/space";
import type { CardImage as CardImageModel } from "@/utils/media/cardModel";

/** The poster's width in a result row (mockup A: 46). */
export const RESULT_ROW_IMAGE_WIDTH = 46;
/** From this font scale up the title gets a second line. */
const TWO_LINE_SCALE = 1.2;

export interface ResultRowProps {
  title: string;
  detail?: string;
  icon?: TideIconName;
  image: CardImageModel;
  round?: boolean;
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  testID?: string;
}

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
  testID,
}: ResultRowProps) {
  const { fontScale } = useWindowDimensions();
  const height = RESULT_ROW_IMAGE_WIDTH / aspect.poster;
  // The whole row lights under a finger, its trailing control's side too.
  const feedback = usePressFeedback(undefined, tide.surface);
  const box = round
    ? { width: RESULT_ROW_IMAGE_WIDTH, height: RESULT_ROW_IMAGE_WIDTH }
    : { width: RESULT_ROW_IMAGE_WIDTH, height };
  return (
    <Animated.View style={[styles.row, feedback.style]}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={feedback.pressIn}
        onPressOut={feedback.pressOut}
        disabled={!onPress}
        style={styles.main}
        accessibilityRole='button'
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        testID={testID}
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
    </Animated.View>
  );
}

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
