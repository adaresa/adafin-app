import { memo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import type { CastCrewPerson } from "@/hooks/useCastCrew";
import { scaleSize } from "@/utils/scaleSize";
import { TVActorCard } from "./TVActorCard";
import { TVFocusRow } from "./TVFocusRow";
import { TVSectionTitle } from "./TVSectionTitle";

export interface TVCastSectionProps {
  cast: CastCrewPerson[];
  onActorPress: (personId: string) => void;
  /** The page's margin, which the row scrolls through. */
  horizontalPadding: number;
}

export const TVCastSection = memo(function TVCastSection({
  cast,
  onActorPress,
  horizontalPadding,
}: TVCastSectionProps) {
  const sizes = useScaledTVSizes();
  const { t } = useTranslation();
  if (cast.length === 0) return null;
  return (
    <View {...TV_SNAP_ROW}>
      <TVSectionTitle>{t("item_card.cast")}</TVSectionTitle>
      <TVFocusRow>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.list, { marginHorizontal: -horizontalPadding }]}
          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingVertical: scaleSize(14),
            gap: sizes.gaps.item,
          }}
        >
          {cast.map((person) => (
            <TVActorCard
              key={person.Id}
              person={person}
              onPress={() => onActorPress(person.Id)}
            />
          ))}
        </ScrollView>
      </TVFocusRow>
    </View>
  );
});

const styles = StyleSheet.create({ list: { overflow: "visible" } });
