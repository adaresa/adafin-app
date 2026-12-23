import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  type ViewInstance,
} from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { scaleSize } from "@/utils/scaleSize";
import { seasonLabel } from "@/utils/seasonLabel";

/** A show's seasons in one line; the remote comes in on the one shown below. */
export function TVSeasonPills({
  seasons,
  selected,
  onSelect,
}: {
  seasons: BaseItemDto[];
  selected?: BaseItemDto;
  onSelect: (season: BaseItemDto) => void;
}) {
  const { t } = useTranslation();
  const margin = useScaledTVSizes().padding.horizontal;
  const [chosen, setChosen] = useState<ViewInstance | null>(null);
  return (
    <TVFocusGuideView
      autoFocus
      destinations={chosen ? [chosen] : undefined}
      style={{ marginHorizontal: -margin }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.row, { paddingHorizontal: margin }]}
      >
        {seasons.map((season, index) => {
          const isChosen = season.Id === selected?.Id;
          return (
            <TVPill
              key={season.Id ?? index}
              label={seasonLabel(
                t,
                season.Name,
                season.IndexNumber ?? season.Name,
              )}
              look={isChosen ? "chosen" : "bare"}
              onPress={() => onSelect(season)}
              refSetter={isChosen ? setChosen : undefined}
            />
          );
        })}
      </ScrollView>
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  list: { overflow: "visible" },
  row: { gap: scaleSize(12), paddingVertical: scaleSize(8) },
});
