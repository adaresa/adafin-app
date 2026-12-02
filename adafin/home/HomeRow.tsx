import { useCallback } from "react";
import { FlatList, type ListRenderItem, StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { ContinueCard } from "@/adafin/design/components/ContinueCard";
import { PosterCard } from "@/adafin/design/components/PosterCard";
import { SectionHeader } from "@/adafin/design/components/SectionHeader";
import { aspect, layout, radii, sizes } from "@/adafin/design/space";
import type { CardModel } from "@/adafin/media/cardModel";

export type HomeRowShape = "continue" | "poster";

const WIDTH: Record<HomeRowShape, number> = {
  continue: sizes.continueWidth,
  poster: sizes.posterWidth,
};
const GAP: Record<HomeRowShape, number> = {
  continue: layout.landscapeGap,
  poster: layout.cardGap,
};
/** Placeholders a skeleton row draws: more than a phone shows at once. */
const SKELETON_CARDS = 4;

export interface HomeRowProps {
  title: string;
  /** A count after the title: Watch's "Movies 214". */
  count?: string;
  caption?: string;
  cards: CardModel[];
  shape: HomeRowShape;
  /** The cards' width instead of the shape's (Read's Continue reading). */
  width?: number;
  first?: boolean;
  onPress?: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
  onSeeAll?: () => void;
  /** The See all as a chevron alone (Watch's shelves). */
  compact?: boolean;
}

/**
 * One of Home's rows (mockup A): a serif header, then a horizontal list of
 * the M7 cards at fixed widths, so the list lays out without measuring and
 * scrolls smoothly. A row with no cards is not drawn (brief §1, no dead ends).
 */
export function HomeRow({
  title,
  count,
  caption,
  cards,
  shape,
  width: cardWidth,
  first,
  onPress,
  onLongPress,
  onSeeAll,
  compact,
}: HomeRowProps) {
  const width = cardWidth ?? WIDTH[shape];
  const gap = GAP[shape];
  const renderItem = useCallback<ListRenderItem<CardModel>>(
    ({ item }) =>
      shape === "continue" ? (
        <ContinueCard
          card={item}
          width={width}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      ) : (
        <PosterCard
          card={item}
          width={width}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      ),
    [shape, width, onPress, onLongPress],
  );
  if (cards.length === 0) return null;
  return (
    <View>
      <SectionHeader
        title={title}
        count={count}
        caption={caption}
        first={first}
        onSeeAll={onSeeAll}
        compact={compact}
      />
      <FlatList
        horizontal
        data={cards}
        keyExtractor={(card) => card.id}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ width: gap }} />}
        getItemLayout={(_, index) => ({
          length: width + gap,
          offset: (width + gap) * index,
          index,
        })}
        initialNumToRender={shape === "continue" ? 3 : 5}
        windowSize={5}
        decelerationRate='fast'
        snapToInterval={width + gap}
        snapToAlignment='start'
      />
    </View>
  );
}

/** A row's shape while it loads: the header's place and grey cards. */
export function HomeRowSkeleton({ shape }: { shape: HomeRowShape }) {
  const width = WIDTH[shape];
  const imageHeight =
    width / (shape === "continue" ? aspect.landscape : aspect.poster);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View style={styles.skeletonHeader} />
      <View style={[styles.content, styles.skeletonRow, { gap: GAP[shape] }]}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <View key={i} style={{ width }}>
            <View style={[styles.block, { height: imageHeight }]} />
            <View style={[styles.line, { marginTop: 9, width: width * 0.7 }]} />
            <View
              style={[styles.line, { marginTop: 6, width: width * 0.45 }]}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenMargin },
  skeletonRow: { flexDirection: "row", overflow: "hidden" },
  skeletonHeader: {
    marginTop: layout.sectionGapAbove,
    marginBottom: layout.sectionGapBelow + 4,
    marginHorizontal: layout.screenMargin,
    width: 120,
    height: 18,
    borderRadius: 4,
    backgroundColor: tide.surface,
  },
  block: { borderRadius: radii.image, backgroundColor: tide.surface },
  line: { height: 10, borderRadius: 4, backgroundColor: tide.surface },
});
