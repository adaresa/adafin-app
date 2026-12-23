import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { DETAIL_OVERVIEW_LINES } from "@/constants/Detail";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { cutOverview, type OverviewLine } from "./overviewCut";

/**
 * A few lines that end in "… more", the whole of it a tap to read the rest.
 * An unseen copy without a line limit measures the lines: on Android a clamped
 * text reports only what it shows.
 */
export function DetailOverview({ text }: { text?: string | null }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [lines, setLines] = useState<OverviewLine[]>([]);
  const body = text?.trim();
  if (!body) return null;
  const clamps = lines.length > DETAIL_OVERVIEW_LINES;
  const more = t("adafin.detail.more");

  return (
    <View style={styles.block}>
      <TideText
        variant='bodySmall'
        color='textBody'
        style={styles.measure}
        onTextLayout={(event) => setLines(event.nativeEvent.lines)}
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
        pointerEvents='none'
      >
        {body}
      </TideText>
      {clamps ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          accessibilityRole='button'
          // The whole text either way: a cut is for the eye.
          accessibilityLabel={body}
          accessibilityHint={
            expanded ? t("item_card.show_less") : t("item_card.show_more")
          }
          style={({ pressed }) => pressed && styles.pressed}
        >
          <TideText
            variant='bodySmall'
            color='textBody'
            numberOfLines={expanded ? undefined : DETAIL_OVERVIEW_LINES}
          >
            {expanded
              ? `${body}  `
              : `${cutOverview(lines, DETAIL_OVERVIEW_LINES, `… ${more}`)}… `}
            <TideText variant='bodySmall' color='accentText'>
              {expanded ? t("adafin.detail.less") : more}
            </TideText>
          </TideText>
        </Pressable>
      ) : (
        <TideText
          variant='bodySmall'
          color='textBody'
          numberOfLines={DETAIL_OVERVIEW_LINES}
        >
          {body}
        </TideText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: layout.screenMargin, paddingTop: 16 },
  measure: {
    position: "absolute",
    top: 16,
    left: layout.screenMargin,
    right: layout.screenMargin,
    opacity: 0,
  },
  pressed: { opacity: 0.6 },
});
