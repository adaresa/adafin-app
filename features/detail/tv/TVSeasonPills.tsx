import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, type ViewInstance } from "react-native";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPill } from "@/components/tv/TVPill";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { scaleSize } from "@/utils/scaleSize";
import { seasonLabel } from "@/utils/seasonLabel";

/** Long enough to walk past a season without loading its episodes. */
const REST_MS = 350;

/**
 * A show's seasons in one line; the remote comes in on the one shown below.
 * Resting on another one shows its episodes, and OK shows them at once.
 */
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
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = () => clearTimeout(resting.current);
  useEffect(() => leave, []);
  return (
    <TVFocusRow entrance={chosen} style={{ marginHorizontal: -margin }}>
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
              onPress={() => {
                leave();
                onSelect(season);
              }}
              onFocus={() => {
                leave();
                if (!isChosen)
                  resting.current = setTimeout(() => onSelect(season), REST_MS);
              }}
              onBlur={leave}
              refSetter={isChosen ? setChosen : undefined}
            />
          );
        })}
      </ScrollView>
    </TVFocusRow>
  );
}

const styles = StyleSheet.create({
  list: { overflow: "visible" },
  row: { gap: scaleSize(12), paddingVertical: scaleSize(8) },
});
