import type { BaseItemPerson } from "@jellyfin/sdk/lib/generated-client/models";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TVFocusGuideView, View } from "react-native";
import { TV_CAST_KINDS, TV_CAST_TEXT_LIMIT } from "@/constants/CastCrew";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useCastCrew, useCreditLines } from "@/hooks/useCastCrew";
import { scaleSize } from "@/utils/scaleSize";
import { TVPill } from "./TVPill";
import { TVSectionTitle } from "./TVSectionTitle";
import { TVText } from "./TVText";

// The least of the row the cast names accept before wrapping under the credits lines.
const CAST_MIN_ROW_SHARE = "40%";

export interface TVCastCrewTextProps {
  people?: BaseItemPerson[] | null;
  /** Opens a person. Without it the names are plain text, as when offline. */
  onPersonPress?: (personId: string) => void;
  showCast?: boolean;
}

/** Who made it: each credit with its names, which open their pages. */
export const TVCastCrewText = memo(function TVCastCrewText({
  people,
  onPersonPress,
  showCast = false,
}: TVCastCrewTextProps) {
  const { t } = useTranslation();
  const credits = useCreditLines(people);
  const cast = useCastCrew(showCast ? people : undefined, {
    kinds: TV_CAST_KINDS,
    limit: TV_CAST_TEXT_LIMIT,
  });
  const showCastLine = cast.length > 0;
  const hasLinks =
    !!onPersonPress &&
    credits.some((line) => line.people.some((person) => person.id));

  if (credits.length === 0 && !showCastLine) return null;

  const lines = (
    <>
      {credits.map((line) => (
        <View key={line.kind} style={styles.credit}>
          <TVText variant='caption' color='text2'>
            {t(`item_card.credits.${line.kind}`, { count: line.people.length })}
          </TVText>
          {onPersonPress ? (
            <View style={styles.names}>
              {line.people.map(({ id, name }) =>
                id ? (
                  <TVPill
                    key={id}
                    label={name}
                    onPress={() => onPersonPress(id)}
                  />
                ) : (
                  <TVText key={name}>{name}</TVText>
                ),
              )}
            </View>
          ) : (
            <TVText>
              {line.people.map((person) => person.name).join(", ")}
            </TVText>
          )}
        </View>
      ))}
      {showCastLine && (
        // A basis, not flex: 1, which on a wrapping row squeezes the names into the leftover sliver.
        <View style={[styles.credit, styles.cast]}>
          <TVText variant='caption' color='text2'>
            {t("item_card.cast")}
          </TVText>
          <TVText>{cast.map((person) => person.Name).join(", ")}</TVText>
        </View>
      )}
    </>
  );

  return (
    <View {...TV_SNAP_ROW}>
      <TVSectionTitle>
        {t(showCastLine ? "item_card.cast_and_crew" : "item_card.crew")}
      </TVSectionTitle>
      {/* The guide spans the page so focus coming down from anywhere in a sideways row above lands on
          the first name; without a name to focus it would be a dead end. */}
      {hasLinks ? (
        <TVFocusGuideView autoFocus style={styles.lines}>
          {lines}
        </TVFocusGuideView>
      ) : (
        <View style={styles.lines}>{lines}</View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  lines: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleSize(40),
    overflow: "visible",
  },
  credit: { gap: scaleSize(12) },
  cast: { flexGrow: 1, flexShrink: 1, flexBasis: CAST_MIN_ROW_SHARE },
  names: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: scaleSize(12),
  },
});
