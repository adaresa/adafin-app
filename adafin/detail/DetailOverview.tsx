import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { DETAIL_OVERVIEW_LINES } from "@/adafin/constants";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";

/**
 * The template's slot 5 (design brief §4.4): the overview in three lines and
 * "more", which opens the rest in place. A copy without a line limit, drawn
 * unseen, counts the lines, since a clamped text reports only what it shows
 * on Android.
 */
export function DetailOverview({ text }: { text?: string | null }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [lines, setLines] = useState(0);
  const body = text?.trim();
  if (!body) return null;
  const clamps = lines > DETAIL_OVERVIEW_LINES;

  return (
    <View style={styles.block}>
      <View>
        <TideText
          variant='bodySmall'
          color='textBody'
          style={styles.measure}
          onTextLayout={(event) => setLines(event.nativeEvent.lines.length)}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          pointerEvents='none'
        >
          {body}
        </TideText>
        <TideText
          variant='bodySmall'
          color='textBody'
          numberOfLines={expanded ? undefined : DETAIL_OVERVIEW_LINES}
        >
          {body}
        </TideText>
      </View>
      {clamps ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          hitSlop={12}
          accessibilityRole='button'
          accessibilityLabel={
            expanded ? t("item_card.show_less") : t("item_card.show_more")
          }
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          <TideText variant='bodySmall' color='accentText'>
            {expanded ? t("adafin.detail.less") : t("adafin.detail.more")}
          </TideText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: layout.screenMargin, paddingTop: 16 },
  measure: { position: "absolute", left: 0, right: 0, opacity: 0 },
  more: { alignSelf: "flex-start", marginTop: 4 },
  pressed: { opacity: 0.6 },
});
