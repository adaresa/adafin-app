import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { layout, sizes } from "@/design/space";
import type { ComingUpTitle } from "@/features/search/useComingUp";
import { releaseLabel } from "@/features/seerr/release";
import { spoken } from "@/utils/media/format";

/** One line for what the user asked for that comes out soon: "Title · New episode Friday  +2". */
export function ComingUpLine({
  titles,
  onPress,
}: {
  titles: readonly ComingUpTitle[];
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [first] = titles;
  if (!first) return null;
  const label = releaseLabel(t, first.release, { locale: i18n?.language });
  const more = titles.length - 1;
  return (
    <PressableScale
      onPress={onPress}
      scale={PRESS_SCALE_SMALL}
      style={styles.line}
      accessibilityRole='button'
      accessibilityLabel={spoken(
        first.title,
        label,
        more > 0 && t("adafin.coming_up.more", { count: more }),
      )}
      accessibilityHint={t("adafin.coming_up.hint")}
      testID='coming-up'
    >
      <TideIcon name='calendar' size={16} color={tide.text2} scaleWithText />
      <View style={styles.words}>
        <TideText variant='bodySmall' numberOfLines={1} style={styles.title}>
          {first.title}
        </TideText>
        <TideText variant='bodySmall' color='text2' style={styles.when}>
          {label}
        </TideText>
      </View>
      {more > 0 ? (
        <TideText variant='secondary' color='text3' tabular>
          {t("adafin.coming_up.more_short", { count: more })}
        </TideText>
      ) : null}
      <TideIcon name='chevronRight' size={14} color={tide.text3} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: sizes.minTarget,
    marginTop: 14,
    paddingHorizontal: layout.screenMargin,
  },
  // At the largest text sizes the date goes under the title.
  words: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: 8,
  },
  title: { flexShrink: 1, fontWeight: "500" },
  when: { flexShrink: 0, maxWidth: "100%" },
});
