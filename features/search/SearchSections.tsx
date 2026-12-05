import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { SEARCH_SECTION_SHOWN } from "@/constants/Search";
import { tide } from "@/design/colors";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { aspect, layout, radii } from "@/design/space";
import { HomeRow } from "@/features/home/HomeRow";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { useSeerr } from "@/features/seerr/useSeerr";
import type { CardModel } from "@/utils/media/cardModel";
import { fromSeerr, seerrKey } from "@/utils/media/fromSeerr";
import { type SeerrTitle } from "./model";
import { RESULT_ROW_IMAGE_WIDTH, ResultSeparator } from "./ResultRow";
import { titleRequestState } from "./requestStatus";

const SKELETON_ROWS = 4;

// New chapters, where you are, or its size.
export const readDetail = (
  t: TFunction,
  series: LibrarySeries,
  card: CardModel,
): string =>
  card.subtitle ??
  [
    card.mediaLabel,
    series.chapters > 0
      ? t("adafin.search.chapter_count", { count: series.chapters })
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

export function Section({
  title,
  count,
  first,
  expanded,
  onExpand,
  children,
}: {
  title: string;
  count: number;
  first?: boolean;
  expanded?: boolean;
  onExpand: () => void;
  children: React.ReactNode[];
}) {
  const { t } = useTranslation();
  return (
    <View>
      <SectionHeader title={title} count={String(count)} first={first} />
      {children.map((child, index) => (
        <View key={index}>
          {index > 0 ? <ResultSeparator /> : null}
          {child}
        </View>
      ))}
      {!expanded && count > SEARCH_SECTION_SHOWN ? (
        <PressableScale
          onPress={onExpand}
          highlight={tide.surface}
          style={styles.showAll}
          accessibilityRole='button'
        >
          <TideText variant='secondary' color='accentText'>
            {t("adafin.search.show_all", { count })}
          </TideText>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function DiscoverShelf({
  title,
  titles,
  first,
  onOpen,
}: {
  title: string;
  titles: SeerrTitle[];
  first: boolean;
  onOpen: (title: SeerrTitle) => void;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const { cards, byKey } = useMemo(() => {
    const map = new Map<string, SeerrTitle>();
    const list = titles.map((entry) => {
      map.set(seerrKey(entry), entry);
      const state = titleRequestState(entry.mediaInfo);
      return fromSeerr(entry, {
        t,
        api: seerrApi,
        subtitle:
          state === "none" ? undefined : t(`adafin.search.status.${state}`),
      });
    });
    return { cards: list, byKey: map };
  }, [titles, t, seerrApi]);
  return (
    <HomeRow
      title={title}
      cards={cards}
      shape='poster'
      first={first}
      onPress={(card) => {
        const entry = byKey.get(card.id);
        if (entry) onOpen(entry);
      }}
    />
  );
}

export function RecentRow({
  text,
  onPress,
  onRemove,
}: {
  text: string;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const feedback = usePressFeedback(undefined, tide.surface);
  return (
    <Animated.View style={[styles.recent, feedback.style]}>
      <Pressable
        onPress={onPress}
        onPressIn={feedback.pressIn}
        onPressOut={feedback.pressOut}
        style={styles.recentMain}
        accessibilityRole='button'
        accessibilityHint={t("adafin.search.recent_hint")}
      >
        <TideIcon name='search' size={15} color={tide.text3} />
        <TideText variant='body' numberOfLines={1} style={styles.recentText}>
          {text}
        </TideText>
      </Pressable>
      <PressableScale
        onPress={onRemove}
        hitSlop={10}
        scale={PRESS_SCALE_SMALL}
        style={styles.recentRemove}
        accessibilityRole='button'
        accessibilityLabel={t("adafin.search.remove_recent", { query: text })}
      >
        <TideIcon name='close' size={13} color={tide.text3} />
      </PressableScale>
    </Animated.View>
  );
}

export function SkeletonRows() {
  return (
    <View
      style={styles.skeleton}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <View style={styles.skeletonImage} />
          <View style={styles.skeletonText}>
            <View style={[styles.skeletonLine, { width: "62%" }]} />
            <View style={[styles.skeletonLine, { width: "38%" }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  showAll: {
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 12,
  },
  recent: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: layout.screenMargin,
  },
  recentMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingVertical: 12,
  },
  recentText: { flex: 1 },
  recentRemove: { padding: 6 },
  skeleton: { paddingTop: 20 },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  skeletonImage: {
    width: RESULT_ROW_IMAGE_WIDTH,
    height: RESULT_ROW_IMAGE_WIDTH / aspect.poster,
    borderRadius: radii.imageSmall,
    backgroundColor: tide.surface,
  },
  skeletonText: { flex: 1, gap: 8 },
  skeletonLine: { height: 10, borderRadius: 4, backgroundColor: tide.surface },
});
