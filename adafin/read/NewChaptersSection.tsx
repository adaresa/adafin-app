import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { READ_NEW_CHAPTERS_SHOWN } from "@/adafin/constants";
import { hairline, layout, sizes } from "@/adafin/design";
import { CardImage } from "@/adafin/design/components/CardImage";
import { NewBadge } from "@/adafin/design/components/NewBadge";
import { PressableScale } from "@/adafin/design/components/PressableScale";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import { TideText } from "@/adafin/design/components/TideText";
import { radii } from "@/adafin/design/space";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import {
  type NewChapterGroup,
  type NewChapterGroupId,
  newChapterTime,
} from "@/adafin/manhwa/library/newChapters";
import type { CardImage as CardImageModel } from "@/adafin/media/cardModel";
import { chapterNumbers, newBadgeLabel, spoken } from "@/adafin/media/format";

const GROUP_LABEL: Record<NewChapterGroupId, string> = {
  today: "adafin.read.today",
  week: "adafin.read.this_week",
  earlier: "adafin.read.earlier",
};

export interface NewChaptersSectionProps {
  groups: NewChapterGroup[];
  /** The series' cover as a card image (headers, request budget). */
  cover: (series: LibrarySeries) => CardImageModel;
  onOpen: (series: LibrarySeries) => void;
}

/**
 * Read's New chapters (mockup A, Read): the series with new chapters under
 * Today, This week and Earlier, each a row with its cover, the chapters in
 * accent, when they came, and the "N new" capsule. A long list shows its
 * first rows and a See all.
 */
export function NewChaptersSection({
  groups,
  cover,
  onOpen,
}: NewChaptersSectionProps) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);
  if (total === 0) return null;
  const now = Date.now();

  // Cut across the groups, keeping their order.
  let left = expanded ? total : READ_NEW_CHAPTERS_SHOWN;
  const shown = groups
    .map((group) => {
      const entries = group.entries.slice(0, Math.max(0, left));
      left -= entries.length;
      return { ...group, entries };
    })
    .filter((group) => group.entries.length > 0);

  return (
    <View>
      <SectionHeader
        title={t("adafin.read.new_chapters")}
        onSeeAll={
          total > READ_NEW_CHAPTERS_SHOWN
            ? () => setExpanded((open) => !open)
            : undefined
        }
        actionLabel={
          expanded ? t("adafin.read.show_less") : t("adafin.design.see_all")
        }
        actionIcon={expanded ? null : "chevronRight"}
      />
      {shown.map((group) => (
        <View key={group.id}>
          <TideText
            variant='eyebrow'
            color='text2'
            accessibilityRole='header'
            style={styles.group}
          >
            {t(GROUP_LABEL[group.id])}
          </TideText>
          {group.entries.map(({ series, newAt }, index) => {
            const chapters = chapterNumbers(t, series.newChapters);
            const when = newChapterTime(t, newAt, now, i18n.language);
            const badge = newBadgeLabel(t, series.newChapters.length);
            return (
              <View key={series.id}>
                {index > 0 ? <View style={styles.hairline} /> : null}
                <PressableScale
                  onPress={() => onOpen(series)}
                  style={styles.row}
                  accessibilityRole='button'
                  accessibilityLabel={spoken(
                    series.title,
                    badge,
                    chapters,
                    when,
                  )}
                >
                  <View style={styles.cover}>
                    <CardImage
                      image={cover(series)}
                      radius={radii.imageSmall}
                    />
                  </View>
                  <View style={styles.lines}>
                    <TideText variant='rowTitle' numberOfLines={2}>
                      {series.title}
                    </TideText>
                    <TideText
                      variant='secondary'
                      color='text2'
                      numberOfLines={2}
                      style={styles.second}
                    >
                      <TideText variant='secondary' color='accentText'>
                        {chapters}
                      </TideText>
                      {when ? ` · ${when}` : null}
                    </TideText>
                  </View>
                  {badge ? <NewBadge label={badge} /> : null}
                </PressableScale>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 6,
    paddingBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.minTarget,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  cover: { width: sizes.smallCoverWidth },
  lines: { flex: 1, minWidth: 0 },
  second: { marginTop: 2 },
  hairline: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: layout.screenMargin + sizes.smallCoverWidth + 12,
  },
});
